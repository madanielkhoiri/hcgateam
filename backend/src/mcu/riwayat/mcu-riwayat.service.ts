// ==================================================
// FILE: backend/src/mcu/riwayat/mcu-riwayat.service.ts
// FUNGSI: Riwayat MCU lengkap satu karyawan dalam satu tampilan:
//         jadwal -> hasil -> rekomendasi -> follow up (berulang) -> induksi ulang.
// ==================================================

import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, UserRole } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { McuAksesService } from '../common/mcu-akses.service';
import { AktorMcu } from '../common/mcu-aktor';

const PENGUNGGAH = {
  select: { id: true, name: true, klinikDikelola: { select: { namaKlinik: true }, take: 1 } },
} as const;

const INDUKSI_SELECT = {
  id: true,
  status: true,
  tambahan: true,
  alasanTambahan: true,
  tanggalDaftar: true,
  tanggalPelaksanaan: true,
  jadwalDisetujuiAt: true,
  buktiDiunggahAt: true,
  selesaiAt: true,
  alasanTolak: true,
  fileLampiran: true,
  fileBukti: true,
  she: { select: { id: true, name: true } },
} satisfies Prisma.InduksiUlangSelect;

const RIWAYAT_JADWAL_INCLUDE = {
  klinik: { select: { id: true, namaKlinik: true } },
  suratPengantar: { select: { id: true, nomorSurat: true, status: true, tanggalTerbit: true } },
  dibuatOleh: { select: { id: true, name: true } },
  hasilMcu: {
    select: {
      id: true,
      tanggalUpload: true,
      tipePengunggah: true,
      statusReview: true,
      fileDihapusAt: true,
      diunggahOleh: PENGUNGGAH,
      rekomendasi: {
        orderBy: { siklusKe: 'asc' },
        select: {
          id: true,
          status: true,
          siklusKe: true,
          tanggalSubmit: true,
          penyakit: true,
          catatanMedisTerbatas: true,
          nomorSuratRujukan: true,
          suratRujukanFu: true,
          filePdfRekomendasi: true,
          filePdfTambahan: true,
          fileCof: true,
          fileSuk: true,
          hasilFollowUpAsalId: true,
          dokter: { select: { id: true, name: true } },
          followUp: {
            select: {
              id: true,
              siklusKe: true,
              status: true,
              posBiaya: true,
              tanggalMulaiFu: true,
              batasWaktuFu: true,
              tanggalPilihanKaryawan: true,
              ditutupAt: true,
              namaKlinikManual: true,
              klinik: { select: { id: true, namaKlinik: true } },
              hasilFollowUp: {
                orderBy: { tanggalSubmit: 'asc' },
                select: {
                  id: true,
                  tanggalSubmit: true,
                  tipePengunggah: true,
                  statusReview: true,
                  fileDihapusAt: true,
                  diunggahOleh: PENGUNGGAH,
                },
              },
            },
          },
          induksiUlang: { select: INDUKSI_SELECT },
        },
      },
    },
  },
} satisfies Prisma.JadwalMcuInclude;

@Injectable()
export class McuRiwayatService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly akses: McuAksesService,
  ) {}

  /**
   * Seluruh siklus MCU satu karyawan, terbaru di atas. Lingkup: HC/Dokter/SHE
   * semua karyawan, Admin Dept departemennya, Karyawan hanya miliknya sendiri.
   * Data medis (penyakit, catatan medis) hanya untuk HC & Dokter.
   */
  async riwayat(karyawanId: number, aktor: AktorMcu) {
    const karyawan = await this.prisma.karyawan.findUnique({
      where: { id: karyawanId },
      select: {
        id: true,
        nik: true,
        nama: true,
        jabatan: true,
        statusKerja: true,
        departemenId: true,
        tanggalMcuTerakhir: true,
        tanggalMcuExpired: true,
        tanggalMcuBerikutnya: true,
        departemen: { select: { id: true, namaDepartemen: true } },
      },
    });
    if (!karyawan) {
      throw new NotFoundException('Karyawan tidak ditemukan');
    }

    const petugas = this.akses.punyaPeran(
      aktor,
      UserRole.HC,
      UserRole.DOKTER,
      UserRole.SHE,
      UserRole.ADMIN_DEPT,
    );
    if (!petugas) {
      const sendiri = await this.akses.karyawanDariAkun(aktor);
      if (sendiri?.id !== karyawan.id) {
        throw new NotFoundException('Karyawan tidak ditemukan');
      }
    }
    const lingkup = await this.akses.departemenLingkup(aktor);
    if (this.akses.diLuarLingkup(lingkup, karyawan.departemenId)) {
      throw new NotFoundException('Karyawan tidak ditemukan');
    }

    const [jadwal, induksiTambahan] = await Promise.all([
      this.prisma.jadwalMcu.findMany({
        where: { karyawanId },
        include: RIWAYAT_JADWAL_INCLUDE,
        orderBy: [{ tanggalMcu: 'desc' }, { id: 'desc' }],
      }),
      this.prisma.induksiUlang.findMany({
        where: { karyawanId, rekomendasiPemicId: null },
        select: INDUKSI_SELECT,
        orderBy: { tanggalDaftar: 'desc' },
      }),
    ]);

    const bolehMedis = this.akses.punyaPeran(aktor, UserRole.HC, UserRole.DOKTER);

    // Path file tidak dikirim; cukup penanda ada/tidaknya berkas.
    const siklus = jadwal.map((item) => ({
      ...item,
      hasilMcu: item.hasilMcu
        ? {
            ...item.hasilMcu,
            rekomendasi: item.hasilMcu.rekomendasi.map(({ filePdfTambahan, ...rekom }) => ({
              ...rekom,
              // Catatan rekomendasi Dokter boleh dibaca semua yang berhak melihat riwayat
              // (termasuk karyawan pemiliknya); nama penyakit tetap HC & Dokter saja.
              penyakit: bolehMedis ? rekom.penyakit : null,
              suratRujukanFu: Boolean(rekom.suratRujukanFu),
              filePdfRekomendasi: Boolean(rekom.filePdfRekomendasi),
              jumlahPdfTambahan: filePdfTambahan.length,
              fileCof: Boolean(rekom.fileCof),
              fileSuk: Boolean(rekom.fileSuk),
              induksiUlang: rekom.induksiUlang ? this.tanpaPath(rekom.induksiUlang) : null,
            })),
          }
        : null,
    }));

    return {
      karyawan,
      siklus,
      induksiTambahan: induksiTambahan.map((item) => this.tanpaPath(item)),
    };
  }

  private tanpaPath<T extends { fileLampiran: string | null; fileBukti: string | null }>(item: T) {
    return { ...item, fileLampiran: Boolean(item.fileLampiran), fileBukti: Boolean(item.fileBukti) };
  }
}
