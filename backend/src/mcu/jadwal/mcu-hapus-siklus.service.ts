// ==================================================
// FILE: backend/src/mcu/jadwal/mcu-hapus-siklus.service.ts
// FUNGSI: Hapus permanen SATU siklus MCU lengkap (jadwal + surat bila tidak
//         dipakai jadwal lain + hasil + rekomendasi + follow up + induksi
//         ulang + file-filenya), mis. untuk membersihkan data uji coba.
//         Khusus Admin Utama (role portal ADMIN / SUPER_ADMIN).
//
// Masa berlaku MCU karyawan dikembalikan ke siklus SELESAI sebelumnya; bila
// tidak ada siklus lain yang selesai, dikosongkan. Hanya diubah bila masa
// berlaku saat ini memang berasal dari siklus yang dihapus.
// ==================================================

import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { StatusInduksiUlang, UserRole } from '@prisma/client';
import { unlinkSync } from 'fs';
import { join } from 'path';
import { PrismaService } from '../../prisma/prisma.service';
import { AktorMcu } from '../common/mcu-aktor';
import { McuFileService } from '../common/mcu-file.service';
import { McuKaryawanService } from '../karyawan/mcu-karyawan.service';
import { formatTanggalIndonesia } from '../mcu-date.util';

const ROLE_ADMIN_UTAMA: UserRole[] = [UserRole.ADMIN, UserRole.SUPER_ADMIN];

function samaTanggal(a: Date | null | undefined, b: Date | null | undefined) {
  if (!a || !b) return false;
  return a.toISOString().slice(0, 10) === b.toISOString().slice(0, 10);
}

@Injectable()
export class McuHapusSiklusService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly berkas: McuFileService,
    private readonly karyawanService: McuKaryawanService,
  ) {}

  async hapusSiklus(jadwalId: number, aktor: AktorMcu) {
    if (!ROLE_ADMIN_UTAMA.includes(aktor.role)) {
      throw new ForbiddenException(
        'Hapus seluruh siklus MCU hanya dapat dilakukan oleh Admin Utama',
      );
    }

    const jadwal = await this.prisma.jadwalMcu.findUnique({
      where: { id: jadwalId },
      include: {
        karyawan: {
          select: { id: true, nama: true, tanggalMcuTerakhir: true },
        },
        suratPengantar: {
          select: { id: true, filePdf: true, _count: { select: { jadwalMcu: true } } },
        },
        hasilMcu: {
          include: {
            rekomendasi: {
              include: {
                induksiUlang: { select: { id: true, status: true, fileLampiran: true, fileBukti: true } },
                followUp: { include: { hasilFollowUp: { select: { fileHasilFu: true } } } },
              },
            },
          },
        },
      },
    });
    if (!jadwal) {
      throw new NotFoundException('Jadwal MCU tidak ditemukan');
    }

    const rekomendasi = jadwal.hasilMcu?.rekomendasi ?? [];
    const induksiSelesai = rekomendasi.some(
      (item) => item.induksiUlang?.status === StatusInduksiUlang.SELESAI,
    );

    // File fisik dikumpulkan dulu, dihapus setelah transaksi berhasil.
    const fileMedis = [
      jadwal.hasilMcu?.fileHasilMcu,
      ...rekomendasi.flatMap((item) => [
        item.filePdfRekomendasi,
        ...(item.filePdfTambahan ?? []),
        item.suratRujukanFu,
        item.fileCof,
        item.fileSuk,
        item.induksiUlang?.fileLampiran,
        item.induksiUlang?.fileBukti,
        ...(item.followUp?.hasilFollowUp.map((hasil) => hasil.fileHasilFu) ?? []),
      ]),
    ];
    // Surat pengantar ikut dihapus hanya bila isinya jadwal ini saja.
    const hapusSurat =
      jadwal.suratPengantar && jadwal.suratPengantar._count.jadwalMcu <= 1
        ? jadwal.suratPengantar
        : null;

    // Masa berlaku hanya dipulihkan bila berasal dari siklus yang dihapus.
    const pulihkanMasaBerlaku =
      induksiSelesai && samaTanggal(jadwal.karyawan.tanggalMcuTerakhir, jadwal.tanggalMcu);

    const masaBerlakuBaru = await this.prisma.$transaction(async (tx) => {
      // Cascade DB: jadwal -> hasil -> rekomendasi -> follow up/hasil FU & induksi.
      await tx.jadwalMcu.delete({ where: { id: jadwal.id } });
      if (hapusSurat) {
        await tx.suratPengantar.delete({ where: { id: hapusSurat.id } });
      }

      if (!pulihkanMasaBerlaku) {
        return undefined;
      }

      const sebelumnya = await tx.induksiUlang.findFirst({
        where: {
          karyawanId: jadwal.karyawanId,
          status: StatusInduksiUlang.SELESAI,
          rekomendasiPemicId: { not: null },
        },
        orderBy: { rekomendasiPemic: { hasilMcu: { jadwalMcu: { tanggalMcu: 'desc' } } } },
        select: {
          rekomendasiPemic: {
            select: { hasilMcu: { select: { jadwalMcu: { select: { tanggalMcu: true } } } } },
          },
        },
      });
      const tanggalSebelumnya = sebelumnya?.rekomendasiPemic?.hasilMcu.jadwalMcu.tanggalMcu;

      if (tanggalSebelumnya) {
        return this.karyawanService.perbaruiMasaBerlaku(jadwal.karyawanId, tanggalSebelumnya, tx);
      }
      return tx.karyawan.update({
        where: { id: jadwal.karyawanId },
        data: { tanggalMcuTerakhir: null, tanggalMcuExpired: null, tanggalMcuBerikutnya: null },
      });
    });

    this.berkas.hapusBanyak(fileMedis);
    if (hapusSurat?.filePdf) {
      try {
        unlinkSync(join(process.cwd(), 'uploads', hapusSurat.filePdf));
      } catch {
        // file sudah tidak ada
      }
    }

    let keteranganMasaBerlaku = 'Masa berlaku MCU karyawan tidak berubah.';
    if (masaBerlakuBaru) {
      keteranganMasaBerlaku = masaBerlakuBaru.tanggalMcuExpired
        ? `Masa berlaku MCU dikembalikan ke siklus sebelumnya (berlaku s/d ${formatTanggalIndonesia(masaBerlakuBaru.tanggalMcuExpired)}).`
        : 'Tidak ada siklus MCU lain yang selesai, masa berlaku MCU karyawan dikosongkan.';
    }

    return {
      message:
        `Seluruh siklus MCU ${jadwal.karyawan.nama} tanggal ${formatTanggalIndonesia(jadwal.tanggalMcu)} dihapus. ` +
        keteranganMasaBerlaku,
      suratIkutDihapus: Boolean(hapusSurat),
      masaBerlakuDipulihkan: pulihkanMasaBerlaku,
    };
  }
}
