// ==================================================
// FILE: backend/src/mcu/dashboard/mcu-dashboard.service.ts
// FUNGSI: Ringkasan alur, durasi proses, dan history MCU
// Referensi: Bagian 4.9 & 4.11 alur-workflow-mcu-periodik-v3.md
// ==================================================

import { Injectable, NotFoundException } from '@nestjs/common';
import { BATAS_MACET_HARI, BULAN_REMINDER_SEBELUM_EXPIRED } from '../mcu.constants';
import {
  JenisMcu,
  StatusFollowUp,
  StatusInduksiUlang,
  StatusKerja,
  StatusPendaftaran,
  StatusRekomendasi,
  StatusReview,
  StatusSuratPengantar,
} from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { durasiHari, hariIni, selisihHari, tambahBulan, tambahHari } from '../mcu-date.util';
import { pecahPenyakit } from '../mcu-penyakit.util';

export type PeriodePenyakit = 'TAHUN' | 'BULAN';

type BarisKasusPenyakit = {
  penyakit: string | null;
  tanggalSubmit: Date;
  hasilMcu: { jadwalMcu: { karyawanId: number } };
};

/** Hitung penyakit terbanyak dari sekumpulan rekomendasi FU: jumlah = karyawan unik yang mengidap. */
function hitungPenyakit(baris: BarisKasusPenyakit[]) {
  const perPenyakit = new Map<string, { nama: string; karyawan: Set<number> }>();
  const semuaKaryawan = new Set<number>();

  for (const item of baris) {
    const karyawanId = item.hasilMcu.jadwalMcu.karyawanId;
    const nama = pecahPenyakit(item.penyakit);

    if (nama.length === 0) {
      continue;
    }

    semuaKaryawan.add(karyawanId);

    for (const n of nama) {
      const entri = perPenyakit.get(n.toLowerCase()) ?? { nama: n, karyawan: new Set<number>() };
      entri.karyawan.add(karyawanId);
      perPenyakit.set(n.toLowerCase(), entri);
    }
  }

  const totalKasus = semuaKaryawan.size;
  const daftar = Array.from(perPenyakit.values())
    .map((entri) => ({
      nama: entri.nama,
      jumlah: entri.karyawan.size,
      persen: totalKasus > 0 ? Math.round((entri.karyawan.size / totalKasus) * 1000) / 10 : 0,
    }))
    .sort((a, b) => b.jumlah - a.jumlah || a.nama.localeCompare(b.nama));

  return { totalKasus, daftar };
}

export type ProsesMacet = {
  jenis: 'REVIEW_HASIL_MCU' | 'REVIEW_HASIL_FU' | 'TERUSKAN_REKOMENDASI' | 'JADWAL_INDUKSI' | 'UPLOAD_HASIL';
  tahap: string;
  pihak: string;
  karyawan: { id: number; nik: string; nama: string };
  departemen: string;
  sejak: Date;
  lamaHari: number;
  batasHari: number;
  href: string;
};

/** Follow Up yang belum FIT (status apa pun selain SELESAI). */
const FU_BELUM_FIT = {
  in: [
    StatusFollowUp.MENUNGGU_TANGGAL,
    StatusFollowUp.TERJADWAL,
    StatusFollowUp.TERLAKSANA,
    StatusFollowUp.TERLAMBAT_RESCHEDULE,
  ],
};

@Injectable()
export class McuDashboardService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Proses yang macet melewati batas hari (BATAS_MACET_HARI) — ditandai
   * merah di dashboard HC supaya pihak terkait bisa ditegur. Urut dari
   * yang paling lama.
   */
  async prosesMacet(): Promise<{ batas: typeof BATAS_MACET_HARI; daftar: ProsesMacet[] }> {
    const sekarang = new Date();
    const hari = hariIni();
    const sebelum = (jumlahHari: number) => new Date(sekarang.getTime() - jumlahHari * 86_400_000);
    const karyawanSelect = { select: { id: true, nik: true, nama: true } };
    const deptSelect = { select: { namaDepartemen: true } };

    const [hasilMcu, hasilFu, rekomendasi, induksi, belumUpload] = await Promise.all([
      this.prisma.hasilMcu.findMany({
        where: {
          statusReview: { in: [StatusReview.MENUNGGU, StatusReview.DIREVIEW] },
          tanggalUpload: { lt: sebelum(BATAS_MACET_HARI.reviewDokter) },
        },
        select: {
          tanggalUpload: true,
          jadwalMcu: { select: { karyawan: karyawanSelect, departemen: deptSelect } },
        },
      }),
      this.prisma.hasilFollowUp.findMany({
        where: {
          statusReview: { in: [StatusReview.MENUNGGU, StatusReview.DIREVIEW] },
          tanggalSubmit: { lt: sebelum(BATAS_MACET_HARI.reviewDokter) },
        },
        select: {
          tanggalSubmit: true,
          followUp: { select: { karyawan: { select: { id: true, nik: true, nama: true, departemen: deptSelect } } } },
        },
      }),
      this.prisma.rekomendasiMcu.findMany({
        where: {
          diteruskanKeKaryawanAt: null,
          tanggalSubmit: { lt: sebelum(BATAS_MACET_HARI.teruskanRekomendasi) },
        },
        select: {
          tanggalSubmit: true,
          hasilMcu: { select: { jadwalMcu: { select: { karyawan: karyawanSelect, departemen: deptSelect } } } },
        },
      }),
      this.prisma.induksiUlang.findMany({
        where: {
          // Pengajuan yang belum diputuskan SHE / ditolak dan belum diajukan ulang.
          status: { in: [StatusInduksiUlang.MENUNGGU, StatusInduksiUlang.DIAJUKAN, StatusInduksiUlang.DITOLAK] },
          tanggalDaftar: { lt: sebelum(BATAS_MACET_HARI.jadwalInduksi) },
        },
        select: { tanggalDaftar: true, karyawan: karyawanSelect, departemen: deptSelect },
      }),
      this.prisma.jadwalMcu.findMany({
        where: {
          statusPendaftaran: { in: [StatusPendaftaran.DRAFT, StatusPendaftaran.TERKUNCI] },
          hasilMcu: null,
          tanggalMcu: { lt: tambahHari(hari, -BATAS_MACET_HARI.uploadHasil) },
        },
        select: { tanggalMcu: true, karyawan: karyawanSelect, departemen: deptSelect },
      }),
    ]);

    const lama = (sejak: Date) => Math.max(0, Math.floor((sekarang.getTime() - sejak.getTime()) / 86_400_000));
    const daftar: ProsesMacet[] = [
      ...hasilMcu.map((item) => ({
        jenis: 'REVIEW_HASIL_MCU' as const,
        tahap: 'Hasil MCU belum direview',
        pihak: 'Dokter',
        karyawan: item.jadwalMcu.karyawan,
        departemen: item.jadwalMcu.departemen.namaDepartemen,
        sejak: item.tanggalUpload,
        lamaHari: lama(item.tanggalUpload),
        batasHari: BATAS_MACET_HARI.reviewDokter,
        href: '/hc/mcu/rekomendasi',
      })),
      ...hasilFu.map((item) => ({
        jenis: 'REVIEW_HASIL_FU' as const,
        tahap: 'Hasil Follow Up belum direview',
        pihak: 'Dokter',
        karyawan: { id: item.followUp.karyawan.id, nik: item.followUp.karyawan.nik, nama: item.followUp.karyawan.nama },
        departemen: item.followUp.karyawan.departemen.namaDepartemen,
        sejak: item.tanggalSubmit,
        lamaHari: lama(item.tanggalSubmit),
        batasHari: BATAS_MACET_HARI.reviewDokter,
        href: '/hc/mcu/follow-up',
      })),
      ...rekomendasi.map((item) => ({
        jenis: 'TERUSKAN_REKOMENDASI' as const,
        tahap: 'Rekomendasi belum diteruskan ke karyawan',
        pihak: 'Admin Dept',
        karyawan: item.hasilMcu.jadwalMcu.karyawan,
        departemen: item.hasilMcu.jadwalMcu.departemen.namaDepartemen,
        sejak: item.tanggalSubmit,
        lamaHari: lama(item.tanggalSubmit),
        batasHari: BATAS_MACET_HARI.teruskanRekomendasi,
        href: '/hc/mcu/rekomendasi',
      })),
      ...induksi.map((item) => ({
        jenis: 'JADWAL_INDUKSI' as const,
        tahap: 'Pengajuan induksi ulang belum disetujui / diajukan ulang',
        pihak: 'SHE / Admin Dept',
        karyawan: item.karyawan,
        departemen: item.departemen.namaDepartemen,
        sejak: item.tanggalDaftar,
        lamaHari: lama(item.tanggalDaftar),
        batasHari: BATAS_MACET_HARI.jadwalInduksi,
        href: '/hc/mcu/induksi-ulang',
      })),
      ...belumUpload.map((item) => ({
        jenis: 'UPLOAD_HASIL' as const,
        tahap: 'Sudah MCU, hasil belum diupload',
        pihak: 'HC / Klinik',
        karyawan: item.karyawan,
        departemen: item.departemen.namaDepartemen,
        sejak: item.tanggalMcu,
        lamaHari: Math.max(0, selisihHari(item.tanggalMcu, hari)),
        batasHari: BATAS_MACET_HARI.uploadHasil,
        href: '/hc/mcu/hasil',
      })),
    ];

    daftar.sort((a, b) => b.lamaHari - a.lamaHari);
    return { batas: BATAS_MACET_HARI, daftar };
  }

  /**
   * Karyawan aktif yang TIDAK BOLEH BEKERJA: MCU sudah expired, masih
   * Follow Up dan belum FIT, atau rekomendasi Dokter terakhirnya UNFIT
   * (tidak layak bekerja - tindak lanjut HC). `departemenIds` = batas departemen
   * (Admin Dept); undefined = semua departemen (HC/SHE/Admin).
   */
  async tidakBolehBekerja(departemenIds?: number[]) {
    const hari = hariIni();

    const karyawan = await this.prisma.karyawan.findMany({
      where: {
        statusKerja: StatusKerja.AKTIF,
        ...(departemenIds ? { departemenId: { in: departemenIds } } : {}),
        OR: [
          { tanggalMcuExpired: { lt: hari } },
          { followUp: { some: { status: FU_BELUM_FIT } } },
          { jadwalMcu: { some: { hasilMcu: { rekomendasi: { some: { status: StatusRekomendasi.UNFIT } } } } } },
        ],
      },
      select: {
        id: true,
        nik: true,
        nama: true,
        jabatan: true,
        tanggalMcuExpired: true,
        departemen: { select: { id: true, namaDepartemen: true } },
        followUp: {
          where: { status: FU_BELUM_FIT },
          select: { status: true, batasWaktuFu: true, tanggalPilihanKaryawan: true, createdAt: true },
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
        jadwalMcu: {
          where: { statusPendaftaran: { in: [StatusPendaftaran.DRAFT, StatusPendaftaran.TERKUNCI] } },
          select: { tanggalMcu: true },
          orderBy: { tanggalMcu: 'asc' },
          take: 1,
        },
      },
      orderBy: [{ departemen: { namaDepartemen: 'asc' } }, { nama: 'asc' }],
    });

    // UNFIT hanya berlaku bila itu keputusan Dokter TERAKHIR karyawan tsb;
    // rekomendasi FIT/FU yang lebih baru mencabutnya.
    const rekomTerakhir = new Map<number, { status: StatusRekomendasi; tanggalSubmit: Date }>();
    if (karyawan.length) {
      const daftarRekom = await this.prisma.rekomendasiMcu.findMany({
        where: { hasilMcu: { jadwalMcu: { karyawanId: { in: karyawan.map((item) => item.id) } } } },
        select: {
          status: true,
          tanggalSubmit: true,
          hasilMcu: { select: { jadwalMcu: { select: { karyawanId: true } } } },
        },
        orderBy: { tanggalSubmit: 'desc' },
      });
      for (const rekom of daftarRekom) {
        const id = rekom.hasilMcu.jadwalMcu.karyawanId;
        if (!rekomTerakhir.has(id)) rekomTerakhir.set(id, { status: rekom.status, tanggalSubmit: rekom.tanggalSubmit });
      }
    }

    return karyawan.flatMap((item) => {
      const expired = item.tanggalMcuExpired !== null && item.tanggalMcuExpired < hari;
      const fu = item.followUp[0] ?? null;
      const terakhir = rekomTerakhir.get(item.id);
      const unfit = terakhir?.status === StatusRekomendasi.UNFIT ? terakhir : null;
      const alasan: string[] = [];
      if (unfit) alasan.push('UNFIT');
      if (expired) alasan.push('MCU_EXPIRED');
      if (fu) alasan.push('FOLLOW_UP');
      if (!alasan.length) return [];

      return {
        karyawan: { id: item.id, nik: item.nik, nama: item.nama, jabatan: item.jabatan },
        departemen: item.departemen,
        alasan,
        tanggalMcuExpired: item.tanggalMcuExpired,
        hariExpired: expired && item.tanggalMcuExpired ? selisihHari(item.tanggalMcuExpired, hari) : null,
        followUp: fu
          ? { status: fu.status, batasWaktuFu: fu.batasWaktuFu, tanggalPilihanKaryawan: fu.tanggalPilihanKaryawan, sejak: fu.createdAt }
          : null,
        unfitSejak: unfit?.tanggalSubmit ?? null,
        jadwalMcuBerikutnya: item.jadwalMcu[0]?.tanggalMcu ?? null,
      };
    });
  }

  /**
   * Lead time MCU terhadap expired: tiap jadwal MCU Berkala (tidak dibatalkan)
   * dibandingkan tanggal MCU-nya dengan expired MCU yang berlaku saat dijadwalkan.
   * biru = MCU paling lambat H-7, kuning = H-6 s/d hari H, merah = H+1 atau lewat.
   * Dikelompokkan per bulan tanggal MCU (YYYY-MM) dalam rentang [dari, sampai].
   */
  async leadTimeMcu(dari: Date, sampai: Date) {
    const jadwal = await this.prisma.jadwalMcu.findMany({
      where: {
        jenisMcu: JenisMcu.BERKALA,
        statusPendaftaran: { not: StatusPendaftaran.DIBATALKAN },
        tanggalMcu: { gte: dari, lte: sampai },
      },
      select: {
        id: true,
        kodeMcu: true,
        tanggalMcu: true,
        tanggalExpiredAcuan: true,
        statusPendaftaran: true,
        karyawan: { select: { id: true, nik: true, nama: true } },
        departemen: { select: { namaDepartemen: true } },
      },
      orderBy: [{ tanggalMcu: 'asc' }, { id: 'asc' }],
    });

    type Kategori = 'biru' | 'kuning' | 'merah';
    const bulanan = new Map<
      string,
      { bulan: string; biru: number; kuning: number; merah: number; tanpaAcuan: number }
    >();
    // Semua bulan dalam rentang tetap tampil walau kosong.
    const indeksAkhir = sampai.getUTCFullYear() * 12 + sampai.getUTCMonth();
    for (let i = dari.getUTCFullYear() * 12 + dari.getUTCMonth(); i <= indeksAkhir; i += 1) {
      const kunci = `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}`;
      bulanan.set(kunci, { bulan: kunci, biru: 0, kuning: 0, merah: 0, tanpaAcuan: 0 });
    }

    const daftar: Array<{
      jadwalId: number;
      kodeMcu: string | null;
      bulan: string;
      karyawan: { id: number; nik: string; nama: string };
      departemen: string;
      tanggalMcu: Date;
      tanggalExpired: Date;
      selisihHari: number;
      kategori: Kategori;
      statusPendaftaran: StatusPendaftaran;
    }> = [];

    for (const item of jadwal) {
      const t = item.tanggalMcu;
      const kunci = `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, '0')}`;
      const baris = bulanan.get(kunci);
      if (!baris) continue;
      if (!item.tanggalExpiredAcuan) {
        baris.tanpaAcuan += 1;
        continue;
      }
      // Negatif = MCU sebelum expired (H-n), positif = sesudah expired (H+n).
      const selisih = selisihHari(item.tanggalExpiredAcuan, item.tanggalMcu);
      const kategori: Kategori = selisih <= -7 ? 'biru' : selisih <= 0 ? 'kuning' : 'merah';
      baris[kategori] += 1;
      daftar.push({
        jadwalId: item.id,
        kodeMcu: item.kodeMcu,
        bulan: kunci,
        karyawan: item.karyawan,
        departemen: item.departemen.namaDepartemen,
        tanggalMcu: item.tanggalMcu,
        tanggalExpired: item.tanggalExpiredAcuan,
        selisihHari: selisih,
        kategori,
        statusPendaftaran: item.statusPendaftaran,
      });
    }

    return { bulan: [...bulanan.values()], daftar };
  }

  /**
   * Kepatuhan MCU per departemen (karyawan aktif): masih berlaku, akan
   * expired (≤ 3 bulan), sudah expired, belum ada data MCU, dan sedang FU.
   * Persen patuh = (berlaku + akan expired) / total.
   */
  async kepatuhanDepartemen() {
    const hari = hariIni();
    const batasAkanExpired = tambahBulan(hari, BULAN_REMINDER_SEBELUM_EXPIRED);

    const [departemen, karyawan] = await Promise.all([
      this.prisma.departemen.findMany({
        where: { aktif: true },
        select: { id: true, namaDepartemen: true },
        orderBy: { namaDepartemen: 'asc' },
      }),
      this.prisma.karyawan.findMany({
        where: { statusKerja: StatusKerja.AKTIF },
        select: {
          departemenId: true,
          tanggalMcuExpired: true,
          followUp: { where: { status: FU_BELUM_FIT }, select: { id: true }, take: 1 },
        },
      }),
    ]);

    type Baris = {
      departemenId: number;
      departemen: string;
      total: number;
      berlaku: number;
      akanExpired: number;
      expired: number;
      belumAdaData: number;
      sedangFu: number;
      persenPatuh: number;
    };
    const peta = new Map<number, Baris>(
      departemen.map((item) => [
        item.id,
        {
          departemenId: item.id,
          departemen: item.namaDepartemen,
          total: 0,
          berlaku: 0,
          akanExpired: 0,
          expired: 0,
          belumAdaData: 0,
          sedangFu: 0,
          persenPatuh: 0,
        },
      ]),
    );

    for (const item of karyawan) {
      const baris = peta.get(item.departemenId);
      if (!baris) continue;
      baris.total += 1;
      if (item.followUp.length) baris.sedangFu += 1;
      const exp = item.tanggalMcuExpired;
      if (!exp) baris.belumAdaData += 1;
      else if (exp < hari) baris.expired += 1;
      else if (exp <= batasAkanExpired) baris.akanExpired += 1;
      else baris.berlaku += 1;
    }

    const daftar = Array.from(peta.values())
      .filter((item) => item.total > 0)
      .map((item) => ({
        ...item,
        persenPatuh: Math.round(((item.berlaku + item.akanExpired) / item.total) * 1000) / 10,
      }));

    const total = daftar.reduce(
      (acc, item) => ({
        total: acc.total + item.total,
        berlaku: acc.berlaku + item.berlaku,
        akanExpired: acc.akanExpired + item.akanExpired,
        expired: acc.expired + item.expired,
        belumAdaData: acc.belumAdaData + item.belumAdaData,
        sedangFu: acc.sedangFu + item.sedangFu,
      }),
      { total: 0, berlaku: 0, akanExpired: 0, expired: 0, belumAdaData: 0, sedangFu: 0 },
    );

    return {
      daftar,
      total: {
        ...total,
        persenPatuh: total.total ? Math.round(((total.berlaku + total.akanExpired) / total.total) * 1000) / 10 : 0,
      },
    };
  }

  /** Angka ringkas per tahap alur untuk kartu dashboard. */
  async ringkasan() {
    const acuan = hariIni();

    const [
      karyawanAktif,
      jatuhTempo,
      jadwalDraft,
      jadwalTerkunci,
      suratDraft,
      hasilMenungguReview,
      rekomendasiFit,
      rekomendasiFu,
      belumDiteruskan,
      fuBerjalan,
      fuTerlambat,
      induksiMenunggu,
      induksiTerjadwal,
      dirumahkan,
    ] = await Promise.all([
      this.prisma.karyawan.count({ where: { statusKerja: StatusKerja.AKTIF } }),
      this.prisma.karyawan.count({
        where: {
          statusKerja: StatusKerja.AKTIF,
          tanggalMcuBerikutnya: { not: null, lte: acuan },
          jadwalMcu: {
            none: {
              statusPendaftaran: {
                in: [StatusPendaftaran.DRAFT, StatusPendaftaran.TERKUNCI],
              },
            },
          },
        },
      }),
      this.prisma.jadwalMcu.count({
        where: { statusPendaftaran: StatusPendaftaran.DRAFT },
      }),
      this.prisma.jadwalMcu.count({
        where: { statusPendaftaran: StatusPendaftaran.TERKUNCI },
      }),
      this.prisma.suratPengantar.count({
        where: { status: StatusSuratPengantar.DRAFT },
      }),
      this.prisma.hasilMcu.count({
        where: {
          statusReview: { in: [StatusReview.MENUNGGU, StatusReview.DIREVIEW] },
        },
      }),
      this.prisma.rekomendasiMcu.count({
        where: { status: StatusRekomendasi.FIT },
      }),
      this.prisma.rekomendasiMcu.count({
        where: { status: StatusRekomendasi.FOLLOW_UP },
      }),
      this.prisma.rekomendasiMcu.count({
        where: { diteruskanKeKaryawanAt: null },
      }),
      this.prisma.followUp.count({
        where: {
          status: {
            in: [
              StatusFollowUp.MENUNGGU_TANGGAL,
              StatusFollowUp.TERJADWAL,
              StatusFollowUp.TERLAKSANA,
            ],
          },
        },
      }),
      this.prisma.followUp.count({
        where: {
          OR: [
            { status: StatusFollowUp.TERLAMBAT_RESCHEDULE },
            {
              batasWaktuFu: { not: null, lt: acuan },
              status: {
                in: [StatusFollowUp.MENUNGGU_TANGGAL, StatusFollowUp.TERJADWAL],
              },
            },
          ],
        },
      }),
      this.prisma.induksiUlang.count({
        where: { status: { in: [StatusInduksiUlang.MENUNGGU, StatusInduksiUlang.DIAJUKAN, StatusInduksiUlang.DITOLAK] } },
      }),
      this.prisma.induksiUlang.count({
        where: { status: { in: [StatusInduksiUlang.TERJADWAL, StatusInduksiUlang.MENUNGGU_VERIFIKASI] } },
      }),
      this.prisma.karyawan.count({
        where: { statusKerja: StatusKerja.DIRUMAHKAN },
      }),
    ]);

    return {
      karyawanAktif,
      karyawanDirumahkan: dirumahkan,
      reminderJatuhTempo: jatuhTempo,
      jadwalDraft,
      jadwalTerkunci,
      suratMenungguKirim: suratDraft,
      hasilMenungguReview,
      rekomendasiFit,
      rekomendasiFollowUp: rekomendasiFu,
      rekomendasiBelumDiteruskan: belumDiteruskan,
      followUpBerjalan: fuBerjalan,
      followUpTerlambat: fuTerlambat,
      induksiMenunggu,
      induksiTerjadwal,
    };
  }

  /** Tren jumlah jadwal MCU per bulan (tahun berjalan) + breakdown status rekomendasi, untuk dashboard modul. */
  async trenDanStatus() {
    const tahun = hariIni().getUTCFullYear();
    const awal = new Date(Date.UTC(tahun, 0, 1));
    const akhir = new Date(Date.UTC(tahun + 1, 0, 1));

    const [jadwal, fit, followUp, unfit] = await Promise.all([
      this.prisma.jadwalMcu.findMany({
        where: { tanggalMcu: { gte: awal, lt: akhir } },
        select: { tanggalMcu: true },
      }),
      this.prisma.rekomendasiMcu.count({
        where: {
          status: StatusRekomendasi.FIT,
          tanggalSubmit: { gte: awal, lt: akhir },
        },
      }),
      this.prisma.rekomendasiMcu.count({
        where: {
          status: StatusRekomendasi.FOLLOW_UP,
          tanggalSubmit: { gte: awal, lt: akhir },
        },
      }),
      this.prisma.rekomendasiMcu.count({
        where: {
          status: StatusRekomendasi.UNFIT,
          tanggalSubmit: { gte: awal, lt: akhir },
        },
      }),
    ]);

    const totalPerBulan = Array.from({ length: 12 }, () => 0);

    for (const row of jadwal) {
      totalPerBulan[row.tanggalMcu.getUTCMonth()] += 1;
    }

    return {
      tahun,
      trenBulanan: totalPerBulan.map((total, index) => ({
        bulan: index + 1,
        total,
      })),
      statusRekomendasi: { fit, followUp, unfit },
    };
  }

  /**
   * Durasi tiap tahapan proses (Bagian 4.9) untuk 50 kasus terakhir.
   */
  async durasiProses() {
    const jadwal = await this.prisma.jadwalMcu.findMany({
      where: { hasilMcu: { isNot: null } },
      include: {
        karyawan: { select: { id: true, nik: true, nama: true } },
        departemen: { select: { namaDepartemen: true } },
        suratPengantar: { select: { tanggalTerbit: true } },
        hasilMcu: {
          include: {
            rekomendasi: {
              orderBy: { tanggalSubmit: 'asc' },
              include: {
                followUp: {
                  include: {
                    hasilFollowUp: { orderBy: { tanggalSubmit: 'asc' } },
                  },
                },
                induksiUlang: { select: { tanggalDaftar: true } },
              },
            },
          },
        },
      },
      orderBy: { tanggalMcu: 'desc' },
      take: 50,
    });

    return jadwal.map((item) => {
      const hasil = item.hasilMcu;
      const rekomPertama = hasil?.rekomendasi[0] ?? null;
      const rekomFit =
        hasil?.rekomendasi.find(
          (rekom) => rekom.status === StatusRekomendasi.FIT,
        ) ?? null;
      const followUp = rekomPertama?.followUp ?? null;
      const hasilFuPertama = followUp?.hasilFollowUp[0] ?? null;

      return {
        jadwalId: item.id,
        karyawan: item.karyawan,
        departemen: item.departemen.namaDepartemen,
        tanggalMcu: item.tanggalMcu,
        jenisMcu: item.jenisMcu,

        // Pendaftaran -> Surat Pengantar
        pendaftaranKeSurat: durasiHari(
          item.createdAt,
          item.suratPengantar?.tanggalTerbit ?? null,
        ),

        // Pelaksanaan -> Upload Hasil
        pelaksanaanKeUpload: durasiHari(
          item.tanggalMcu,
          hasil?.tanggalUpload ?? null,
        ),

        // Upload Hasil -> Rekomendasi
        uploadKeRekomendasi: durasiHari(
          hasil?.tanggalUpload ?? null,
          rekomPertama?.tanggalSubmit ?? null,
        ),

        // Rekomendasi -> Diteruskan ke Karyawan
        rekomendasiKeKaryawan: durasiHari(
          rekomPertama?.tanggalSubmit ?? null,
          rekomPertama?.diteruskanKeKaryawanAt ?? null,
        ),

        // Rekom FU -> Karyawan Pilih Tanggal
        rekomFuKePilihTanggal: durasiHari(
          rekomPertama?.tanggalSubmit ?? null,
          followUp?.tanggalPilihanKaryawan ?? null,
        ),

        // FU Terlaksana -> Submit Hasil
        fuKeSubmitHasil: durasiHari(
          followUp?.tanggalPilihanKaryawan ?? null,
          hasilFuPertama?.tanggalSubmit ?? null,
        ),

        // FIT -> Pendaftaran Induksi Ulang
        fitKeInduksi: durasiHari(
          rekomFit?.tanggalSubmit ?? null,
          rekomFit?.induksiUlang?.tanggalDaftar ?? null,
        ),

        // Total siklus FU (batas 2 bulan)
        totalSiklusFu: durasiHari(
          item.tanggalMcu,
          followUp?.ditutupAt ?? rekomFit?.tanggalSubmit ?? null,
        ),

        jumlahSiklus: hasil?.rekomendasi.length ?? 0,
        statusAkhir:
          hasil?.rekomendasi[hasil.rekomendasi.length - 1]?.status ?? null,
      };
    });
  }

  /**
   * Rekap penyakit penyebab Follow Up (diisi Dokter di rekomendasi) — penyakit
   * terbanyak per tahun atau per bulan, plus rincian per bulan (mode TAHUN)
   * atau per hari (mode BULAN). Satu karyawan dihitung sekali per penyakit di
   * periode yang sama walau FU-nya berulang. Data medis: pemanggil wajib HC/Dokter.
   */
  async penyakitTerbanyak(periode: PeriodePenyakit, tahun: number, bulan?: number) {
    const awal =
      periode === 'BULAN'
        ? new Date(Date.UTC(tahun, (bulan ?? 1) - 1, 1))
        : new Date(Date.UTC(tahun, 0, 1));
    const akhir =
      periode === 'BULAN'
        ? new Date(Date.UTC(tahun, bulan ?? 1, 1))
        : new Date(Date.UTC(tahun + 1, 0, 1));

    const [baris, rentangData] = await Promise.all([
      this.prisma.rekomendasiMcu.findMany({
        where: {
          status: { in: [StatusRekomendasi.FOLLOW_UP, StatusRekomendasi.UNFIT] },
          penyakit: { not: null },
          tanggalSubmit: { gte: awal, lt: akhir },
        },
        select: {
          penyakit: true,
          tanggalSubmit: true,
          hasilMcu: { select: { jadwalMcu: { select: { karyawanId: true } } } },
        },
        orderBy: { tanggalSubmit: 'asc' },
      }),
      this.prisma.rekomendasiMcu.aggregate({
        where: { status: { in: [StatusRekomendasi.FOLLOW_UP, StatusRekomendasi.UNFIT] }, penyakit: { not: null } },
        _min: { tanggalSubmit: true },
        _max: { tanggalSubmit: true },
      }),
    ]);

    const utama = hitungPenyakit(baris);

    const jumlahRincian =
      periode === 'BULAN'
        ? new Date(Date.UTC(tahun, bulan ?? 1, 0)).getUTCDate()
        : 12;

    const rincian = Array.from({ length: jumlahRincian }, (_, index) => {
      const kunci = index + 1;
      const hasil = hitungPenyakit(
        baris.filter((item) =>
          periode === 'BULAN'
            ? item.tanggalSubmit.getUTCDate() === kunci
            : item.tanggalSubmit.getUTCMonth() + 1 === kunci,
        ),
      );

      return {
        kunci,
        totalKasus: hasil.totalKasus,
        teratas: hasil.daftar[0]
          ? { nama: hasil.daftar[0].nama, jumlah: hasil.daftar[0].jumlah }
          : null,
      };
    });

    const tahunSekarang = new Date().getUTCFullYear();
    const tahunAwal = rentangData._min.tanggalSubmit?.getUTCFullYear() ?? tahunSekarang;
    const tahunAkhir = Math.max(
      rentangData._max.tanggalSubmit?.getUTCFullYear() ?? tahunSekarang,
      tahunSekarang,
    );

    return {
      periode,
      tahun,
      bulan: periode === 'BULAN' ? bulan ?? 1 : null,
      totalKasus: utama.totalKasus,
      penyakit: utama.daftar,
      rincian,
      tahunTersedia: Array.from(
        { length: tahunAkhir - tahunAwal + 1 },
        (_, index) => tahunAkhir - index,
      ),
    };
  }

  /** History lengkap satu karyawan: seluruh siklus MCU sampai FIT. Nama penyakit hanya untuk HC/Dokter. */
  async historyKaryawan(karyawanId: number, bolehLihatPenyakit = false) {
    const karyawan = await this.prisma.karyawan.findUnique({
      where: { id: karyawanId },
      include: {
        departemen: { select: { id: true, namaDepartemen: true } },
        jadwalMcu: {
          include: {
            klinik: { select: { id: true, namaKlinik: true } },
            suratPengantar: {
              select: {
                id: true,
                nomorSurat: true,
                tanggalTerbit: true,
                status: true,
              },
            },
            hasilMcu: {
              include: {
                rekomendasi: {
                  include: {
                    dokter: { select: { id: true, name: true } },
                    followUp: {
                      include: {
                        hasilFollowUp: {
                          orderBy: { tanggalSubmit: 'asc' },
                          select: {
                            id: true,
                            tanggalSubmit: true,
                            statusReview: true,
                            tipePengunggah: true,
                            fileDihapusAt: true,
                          },
                        },
                      },
                    },
                    induksiUlang: {
                      select: {
                        id: true,
                        status: true,
                        tanggalDaftar: true,
                        tanggalPelaksanaan: true,
                      },
                    },
                  },
                  orderBy: { siklusKe: 'asc' },
                },
              },
            },
          },
          orderBy: { tanggalMcu: 'desc' },
        },
      },
    });

    if (!karyawan) {
      throw new NotFoundException('Karyawan tidak ditemukan');
    }

    const riwayat = bolehLihatPenyakit
      ? karyawan.jadwalMcu
      : karyawan.jadwalMcu.map((jadwal) =>
          jadwal.hasilMcu
            ? {
                ...jadwal,
                hasilMcu: {
                  ...jadwal.hasilMcu,
                  rekomendasi: jadwal.hasilMcu.rekomendasi.map((rekom) => ({
                    ...rekom,
                    penyakit: null,
                  })),
                },
              }
            : jadwal,
        );

    const seluruhRekomendasi = karyawan.jadwalMcu.flatMap(
      (jadwal) => jadwal.hasilMcu?.rekomendasi ?? [],
    );

    return {
      karyawan: {
        id: karyawan.id,
        nik: karyawan.nik,
        nama: karyawan.nama,
        jabatan: karyawan.jabatan,
        departemen: karyawan.departemen,
        statusKerja: karyawan.statusKerja,
        statusKesehatanDirumahkan: karyawan.statusKesehatanDirumahkan,
        tanggalMcuTerakhir: karyawan.tanggalMcuTerakhir,
        tanggalMcuExpired: karyawan.tanggalMcuExpired,
        tanggalMcuBerikutnya: karyawan.tanggalMcuBerikutnya,
      },
      statistik: {
        totalJadwal: karyawan.jadwalMcu.length,
        totalRekomendasi: seluruhRekomendasi.length,
        totalSiklusFollowUp: seluruhRekomendasi.filter(
          (rekom) => rekom.status === StatusRekomendasi.FOLLOW_UP,
        ).length,
        totalFit: seluruhRekomendasi.filter(
          (rekom) => rekom.status === StatusRekomendasi.FIT,
        ).length,
        totalUnfit: seluruhRekomendasi.filter(
          (rekom) => rekom.status === StatusRekomendasi.UNFIT,
        ).length,
      },
      riwayat,
    };
  }
}
