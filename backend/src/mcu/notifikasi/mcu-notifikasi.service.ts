// ==================================================
// FILE: backend/src/mcu/notifikasi/mcu-notifikasi.service.ts
// FUNGSI: Pencatatan & pengiriman notifikasi MCU
// Referensi: Bagian 4.13 alur-workflow-mcu-periodik-v3.md
// Notifikasi operasional MCU memakai in-app dan WhatsApp.
// ==================================================

import { Injectable, Logger, Optional } from '@nestjs/common';
import {
  KanalNotifikasi,
  Prisma,
  StatusKirimNotifikasi,
  TipeNotifikasiMcu,
  UserRole,
} from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { WebPushService } from '../../web-push/web-push.service';
import { WhatsappService } from '../../whatsapp/whatsapp.service';

export type TargetNotifikasi = {
  penerimaId?: number | null;
  penerimaEmail?: string | null;
};

export type IsiNotifikasi = TargetNotifikasi & {
  tipe: TipeNotifikasiMcu;
  refTabel: string;
  refId: number;
  judul: string;
  pesan: string;
  kanal?: KanalNotifikasi;
  /**
   * Kirim WA ke nomor HP pada akun login (Manajemen Akun) bila penerima
   * bukan karyawan bernomor WA - untuk Dokter, Klinik, dan Admin Dept.
   */
  waKeAkun?: boolean;
  /** WhatsApp hanya dikirim untuk pemicu yang tercantum di kebutuhan MCU. */
  waAktif?: boolean;
  /** Nomor langsung dipakai untuk pengingat H-3 meski akun karyawan belum tertaut. */
  waNomor?: string | null;
  waNama?: string | null;
};

type KlienPrisma = Prisma.TransactionClient | PrismaService;

@Injectable()
export class McuNotifikasiService {
  private readonly logger = new Logger(McuNotifikasiService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly webPush?: WebPushService,
    @Optional() private readonly whatsapp?: WhatsappService,
  ) {}

  /**
   * Catat notifikasi. Kanal in-app langsung berstatus TERKIRIM,
   * kanal email menunggu worker SMTP mengirim.
   */
  async kirim(isi: IsiNotifikasi, tx?: Prisma.TransactionClient) {
    const klien: KlienPrisma = tx ?? this.prisma;
    const kanal = isi.kanal ?? KanalNotifikasi.IN_APP;
    const langsungTerkirim = kanal === KanalNotifikasi.IN_APP;

    return klien.logNotifikasiMcu.create({
      data: {
        tipe: isi.tipe,
        refTabel: isi.refTabel,
        refId: isi.refId,
        penerimaId: isi.penerimaId ?? null,
        penerimaEmail: isi.penerimaEmail ?? null,
        judul: isi.judul,
        pesan: isi.pesan,
        kanal,
        statusKirim: langsungTerkirim
          ? StatusKirimNotifikasi.TERKIRIM
          : StatusKirimNotifikasi.MENUNGGU,
        waktuKirim: langsungTerkirim ? new Date() : null,
      },
    });
  }

  /** Kirim in-app/web push; WhatsApp hanya dikirim jika pemicu mengaktifkannya. */
  async kirimBanyak(
    daftar: IsiNotifikasi[],
    tx?: Prisma.TransactionClient,
  ): Promise<void> {
    for (const isi of daftar) {
      await this.kirim(isi, tx);
      if (isi.kanal === undefined || isi.kanal === KanalNotifikasi.IN_APP) {
        if (isi.penerimaId && this.webPush) {
          await this.webPush.sendToUser(isi.penerimaId, {
            title: isi.judul,
            body: isi.pesan,
            url: '/mcu/notifikasi',
          });
        }
        // WhatsApp dibatasi pada peristiwa yang secara eksplisit mengaktifkannya.
        if (isi.waAktif && this.whatsapp?.aktif) {
          const karyawan = isi.penerimaId
            ? await this.prisma.karyawan.findFirst({ where: { akunId: isi.penerimaId }, select: { nama: true, noTelepon: true } })
            : null;
          let tujuan: { nama: string; nomor: string } | null = isi.waNomor
            ? { nama: isi.waNama ?? 'Karyawan', nomor: isi.waNomor }
            : karyawan?.noTelepon
            ? { nama: karyawan.nama, nomor: karyawan.noTelepon }
            : null;
          if (!tujuan && isi.penerimaId && isi.waKeAkun) {
            const akun = await this.prisma.user.findUnique({
              where: { id: isi.penerimaId },
              select: { name: true, phoneNumber: true, isActive: true },
            });
            if (akun?.isActive && akun.phoneNumber) {
              tujuan = { nama: akun.name, nomor: akun.phoneNumber };
            }
          }
          if (tujuan) {
            await this.whatsapp.kirim(tujuan.nomor, `Halo, *${tujuan.nama}* 👋\n\n*${isi.judul}*\n\n${isi.pesan}\n\nMohon diperhatikan. Terima kasih 🙏`, undefined, 'HC');
          }
        }
      }
    }
  }

  /**
   * Bentuk target notifikasi untuk seluruh pemegang satu peran MCU.
   * Dipakai untuk tembusan ke HC, Dokter, dan SHE.
   */
  async penerimaPeran(peran: UserRole): Promise<TargetNotifikasi[]> {
    const akun = await this.prisma.user.findMany({
      where: { role: peran, isActive: true },
      select: { id: true, email: true },
    });

    return akun.map((item) => ({
      penerimaId: item.id,
      penerimaEmail: item.email,
    }));
  }

  /**
   * Akun Admin Dept untuk satu departemen: role ADMIN_DEPT yang kolom
   * Departemen di akunnya sama dengan nama departemen tersebut.
   */
  async penerimaAdminDept(namaDepartemen: string | null | undefined): Promise<TargetNotifikasi[]> {
    const nama = namaDepartemen?.trim();

    if (!nama) {
      return [];
    }

    const akunAdmin = await this.prisma.user.findMany({
      where: {
        role: UserRole.ADMIN_DEPT,
        isActive: true,
        departemen: { equals: nama, mode: 'insensitive' },
      },
      select: { id: true, email: true },
    });
    const normal = nama.toLocaleUpperCase('id-ID').replace(/[._-]+/g, ' ').trim();
    const canonical = ['PRO', 'OPD'].includes(normal) ? 'PRODUKSI' : normal === 'PLT' ? 'PLANT' : normal;
    const departemen = await this.prisma.departemen.findFirst({
      where: { namaDepartemen: { equals: canonical, mode: 'insensitive' } },
      select: { id: true },
    });
    const akunPic = departemen ? await this.prisma.user.findMany({
      where: { isActive: true, accessKeys: { has: `MCU_PIC_DEPT:${departemen.id}` } },
      select: { id: true, email: true },
    }) : [];
    const gabung = new Map([...akunAdmin, ...akunPic].map((item) => [item.id, item]));
    return [...gabung.values()].map((item) => ({ penerimaId: item.id, penerimaEmail: item.email }));
  }

  /** Admin OPD Produksi atau Admin Plant yang bertugas melengkapi sertifikat operator. */
  async penerimaPetugasSertifikat(namaDepartemen: string | null | undefined): Promise<TargetNotifikasi[]> {
    const nama = namaDepartemen?.trim();
    if (!nama) return [];
    const dept = nama.toLocaleUpperCase('id-ID').replace(/[._-]+/g, ' ').trim();
    const produksi = ['PRODUKSI', 'PRO', 'OPD'].includes(dept);
    const plant = ['PLANT', 'PLT'].includes(dept);
    if (!produksi && !plant) return [];

    const akun = await this.prisma.user.findMany({
      where: {
        role: UserRole.ADMIN_DEPT,
        isActive: true,
        departemen: { equals: nama, mode: 'insensitive' },
      },
      select: {
        id: true,
        email: true,
        jabatan: true,
        profilKaryawan: { select: { jabatan: true } },
      },
    });
    const pola = produksi ? /\bADMIN\s+OPD\b|\bOPD\s+ADMIN\b/i : /\bADMIN\s+PLANT\b|\bPLANT\s+ADMIN\b/i;
    return akun
      .filter((item) => pola.test(item.jabatan?.trim() || item.profilKaryawan?.jabatan || ''))
      .map((item) => ({ penerimaId: item.id, penerimaEmail: item.email }));
  }

  /** Bangun payload notifikasi untuk semua pemegang satu role. */
  async untukPeran(
    peran: UserRole,
    isi: Omit<IsiNotifikasi, 'penerimaId' | 'penerimaEmail'>,
  ): Promise<IsiNotifikasi[]> {
    const penerima = await this.penerimaPeran(peran);

    return penerima.flatMap((target) => this.duaKanal({ ...isi, ...target }));
  }

  /**
   * Notifikasi MCU dicatat in-app. Pengiriman keluar memakai WhatsApp pada
   * kirimBanyak; email tidak lagi dibuat untuk alur MCU.
   */
  duaKanal(isi: IsiNotifikasi): IsiNotifikasi[] {
    return [{ ...isi, kanal: KanalNotifikasi.IN_APP }];
  }

  async daftar(params: {
    penerimaId?: number;
    tipe?: TipeNotifikasiMcu;
    statusKirim?: StatusKirimNotifikasi;
    belumDibaca?: boolean;
    batas?: number;
  }) {
    return this.prisma.logNotifikasiMcu.findMany({
      where: {
        ...(params.penerimaId ? { penerimaId: params.penerimaId } : {}),
        ...(params.tipe ? { tipe: params.tipe } : {}),
        ...(params.statusKirim ? { statusKirim: params.statusKirim } : {}),
        ...(params.belumDibaca ? { dibacaAt: null } : {}),
      },
      include: {
        penerima: { select: { id: true, name: true, email: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: params.batas ?? 100,
    });
  }

  async tandaiDibaca(id: number, penerimaId: number) {
    const hasil = await this.prisma.logNotifikasiMcu.updateMany({
      where: { id, penerimaId },
      data: { dibacaAt: new Date() },
    });

    return { diperbarui: hasil.count };
  }

  /**
   * Tandai antrean email sebagai terkirim.
   * Titik integrasi SMTP internal/Outlook dipasang di sini.
   */
  async prosesAntreanEmail() {
    const antrean = await this.prisma.logNotifikasiMcu.findMany({
      where: {
        kanal: KanalNotifikasi.EMAIL_OUTLOOK,
        statusKirim: StatusKirimNotifikasi.MENUNGGU,
      },
      take: 200,
    });

    for (const item of antrean) {
      this.logger.log(
        `Email MCU ${item.tipe} untuk ${item.penerimaEmail ?? '-'} disiapkan`,
      );
    }

    const hasil = await this.prisma.logNotifikasiMcu.updateMany({
      where: { id: { in: antrean.map((item) => item.id) } },
      data: {
        statusKirim: StatusKirimNotifikasi.TERKIRIM,
        waktuKirim: new Date(),
      },
    });

    return { diproses: hasil.count };
  }

  async ringkasan() {
    const kelompok = await this.prisma.logNotifikasiMcu.groupBy({
      by: ['tipe', 'statusKirim'],
      _count: { _all: true },
    });

    return kelompok.map((item) => ({
      tipe: item.tipe,
      statusKirim: item.statusKirim,
      jumlah: item._count._all,
    }));
  }
}
