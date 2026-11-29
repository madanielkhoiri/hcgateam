// ==================================================
// FILE: backend/src/gudang/tool-borrowing-notif.service.ts
// FUNGSI: Notifikasi WA ke grup bila alat dipinjam lebih dari 1 x 24 jam
// dan belum dikembalikan. Dicek tiap jam; satu peminjaman dikirim sekali
// saat lewat 24 jam lalu diulang tiap 24 jam selama belum kembali. Semua
// alat terlambat pada satu pengecekan digabung jadi satu pesan.
// Grup tujuan dipilih Admin (disimpan di app_settings).
// ==================================================

import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
} from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { UserRole } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { WhatsappService } from '../whatsapp/whatsapp.service';

const KUNCI_GRUP = 'PEMINJAMAN_ALAT_WA_GRUP';
const JAM = 60 * 60 * 1000;
const BATAS_PINJAM = 24 * JAM;
/**
 * Jeda ulang notifikasi. Sedikit di bawah 24 jam karena pengecekan berjalan
 * tiap jam tepat: tanpa toleransi, kiriman ulang mundur 1 jam setiap hari.
 */
const JEDA_ULANG = 24 * JAM - 10 * 60 * 1000;

type Actor = { id: number; role: UserRole };
export type GrupWa = { id: string; nama: string };

function formatWaktu(tanggal: Date) {
  return `${new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Makassar',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(tanggal)} WITA`;
}

export function formatLama(ms: number) {
  const totalJam = Math.floor(ms / JAM);
  const hari = Math.floor(totalJam / 24);
  const jam = totalJam % 24;
  return [hari ? `${hari} hari` : '', jam || !hari ? `${jam} jam` : ''].filter(Boolean).join(' ');
}

@Injectable()
export class ToolBorrowingNotifService {
  private readonly logger = new Logger(ToolBorrowingNotifService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly whatsapp: WhatsappService,
  ) {}

  private wajibAdmin(actor: Actor) {
    if (actor.role !== UserRole.ADMIN && actor.role !== UserRole.SUPER_ADMIN) {
      throw new ForbiddenException('Menu ini hanya dapat dikelola Admin');
    }
  }

  private async grupTersimpan(): Promise<GrupWa | null> {
    const row = await this.prisma.appSetting.findUnique({ where: { key: KUNCI_GRUP } });
    if (!row) return null;
    try {
      const data = JSON.parse(row.value) as Partial<GrupWa>;
      return data.id ? { id: String(data.id), nama: String(data.nama ?? data.id) } : null;
    } catch {
      return null;
    }
  }

  async pengaturan(actor: Actor) {
    this.wajibAdmin(actor);
    return { grup: await this.grupTersimpan(), waAktif: this.whatsapp.aktif };
  }

  async simpanGrup(actor: Actor, body: { id?: string; nama?: string }) {
    this.wajibAdmin(actor);
    const id = String(body.id || '').trim();
    if (!id) {
      await this.prisma.appSetting.deleteMany({ where: { key: KUNCI_GRUP } });
      return { grup: null };
    }
    if (!id.endsWith('@g.us')) throw new BadRequestException('ID grup WA tidak valid');
    const grup: GrupWa = { id, nama: String(body.nama || '').trim() || id };
    await this.prisma.appSetting.upsert({
      where: { key: KUNCI_GRUP },
      update: { value: JSON.stringify(grup) },
      create: { key: KUNCI_GRUP, value: JSON.stringify(grup) },
    });
    return { grup };
  }

  async daftarGrup(actor: Actor) {
    this.wajibAdmin(actor);
    try {
      return await this.whatsapp.daftarGrup();
    } catch (error) {
      throw new BadRequestException(
        `${(error as Error).message}. Pastikan nomor WA pengirim GA sudah masuk ke grup tujuan.`,
      );
    }
  }

  async kirimTes(actor: Actor) {
    this.wajibAdmin(actor);
    const grup = await this.grupTersimpan();
    if (!grup) throw new BadRequestException('Pilih dan simpan grup WA terlebih dahulu');
    const ok = await this.whatsapp.kirim(
      grup.id,
      '✅ *Tes Notifikasi Peminjaman Alat*\nGrup ini akan menerima pemberitahuan bila ada alat yang dipinjam lebih dari 1 × 24 jam dan belum dikembalikan.\n\n_HCGA CONNECT_',
    );
    if (!ok) throw new BadRequestException('Pesan tes gagal dikirim. Cek token Fonnte dan keanggotaan nomor GA di grup.');
    return { ok: true };
  }

  /** Susun pesan gabungan untuk semua peminjaman yang terlambat. */
  susunPesan(
    rows: Array<{ borrowedAt: Date; tool: { code: string; name: string; owner: string }; borrower: { nrp: string; name: string } }>,
    sekarang: Date,
  ) {
    const daftar = rows.map((row, i) =>
      [
        `${i + 1}. *${row.tool.name} (${row.tool.code})* — Tim ${row.tool.owner === 'ELECTRIC' ? 'Electric' : 'GA'}`,
        `   Peminjam : ${row.borrower.name} — NRP ${row.borrower.nrp}`,
        `   Dipinjam : ${formatWaktu(row.borrowedAt)}`,
        `   Lama pinjam : ${formatLama(sekarang.getTime() - row.borrowedAt.getTime())}`,
      ].join('\n'),
    );
    return [
      '⚠️ *PEMINJAMAN ALAT TERLAMBAT*',
      `Batas peminjaman 1 × 24 jam. ${rows.length} alat berikut belum dikembalikan:`,
      '',
      daftar.join('\n\n'),
      '',
      'Mohon segera dikembalikan melalui menu Pengembalian di HCGA CONNECT.',
    ].join('\n');
  }

  @Cron('0 * * * *')
  async jalankanTerjadwal() {
    try {
      await this.cekTerlambat();
    } catch (error) {
      this.logger.error(`Cek keterlambatan peminjaman alat gagal: ${(error as Error).message}`);
    }
  }

  /** Kirim notifikasi keterlambatan. Mengembalikan jumlah peminjaman yang dilaporkan. */
  async cekTerlambat(sekarang = new Date()) {
    if (!this.whatsapp.aktif) return 0;
    const grup = await this.grupTersimpan();
    if (!grup) return 0;
    const rows = await this.prisma.toolLoan.findMany({
      where: {
        returnedAt: null,
        borrowedAt: { lte: new Date(sekarang.getTime() - BATAS_PINJAM) },
        OR: [
          { overdueNotifiedAt: null },
          { overdueNotifiedAt: { lte: new Date(sekarang.getTime() - JEDA_ULANG) } },
        ],
      },
      include: { tool: true, borrower: true },
      orderBy: { borrowedAt: 'asc' },
    });
    if (!rows.length) return 0;
    const ok = await this.whatsapp.kirim(grup.id, this.susunPesan(rows, sekarang));
    if (!ok) return 0;
    await this.prisma.toolLoan.updateMany({
      where: { id: { in: rows.map((row) => row.id) } },
      data: { overdueNotifiedAt: sekarang },
    });
    return rows.length;
  }
}
