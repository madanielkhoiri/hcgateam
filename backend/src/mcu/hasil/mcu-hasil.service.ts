// ==================================================
// FILE: backend/src/mcu/hasil/mcu-hasil.service.ts
// FUNGSI: Upload & pengelolaan hasil MCU mentah
// Referensi: Bagian 4.4 & 4.12 alur-workflow-mcu-periodik-v3.md
// File mentah hanya dapat diakses HC & Dokter.
// ==================================================

import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import {
  Prisma,
  StatusPendaftaran,
  StatusReview,
  StatusSuratPengantar,
  TipeNotifikasiMcu,
  UserRole,
} from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { hasilHalaman, paramHalaman } from '../../common/pagination.util';
import { McuAksesService } from '../common/mcu-akses.service';
import { AktorMcu } from '../common/mcu-aktor';
import { McuFileService } from '../common/mcu-file.service';
import { BULAN_RETENSI_DOKUMEN } from '../mcu.constants';
import { hariIni, tambahBulan } from '../mcu-date.util';
import { McuNotifikasiService } from '../notifikasi/mcu-notifikasi.service';
import { McuLogAksesService } from '../common/mcu-log-akses.service';

const HASIL_INCLUDE = {
  jadwalMcu: {
    include: {
      karyawan: {
        select: { id: true, nik: true, nama: true, akunId: true, email: true },
      },
      departemen: { select: { id: true, namaDepartemen: true } },
      klinik: { select: { id: true, namaKlinik: true, terkoneksi: true } },
    },
  },
  // Nama klinik pengunggah ditampilkan di kolom "Diunggah Oleh".
  diunggahOleh: {
    select: { id: true, name: true, klinikDikelola: { select: { namaKlinik: true }, take: 1 } },
  },
  rekomendasi: {
    select: {
      id: true,
      status: true,
      tanggalSubmit: true,
      siklusKe: true,
      dokter: { select: { id: true, name: true } },
    },
    orderBy: { tanggalSubmit: 'desc' },
  },
} satisfies Prisma.HasilMcuInclude;

@Injectable()
export class McuHasilService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly akses: McuAksesService,
    private readonly berkas: McuFileService,
    private readonly notifikasi: McuNotifikasiService,
    @Optional() private readonly logAkses?: McuLogAksesService,
  ) {}

  /**
   * Daftar hasil MCU; metadata boleh dilihat HC, Dokter, Admin Dept, dan
   * Klinik (terkoneksi, untuk lihat antrean uploadnya sendiri) — BUKAN
   * Karyawan, karena ini daftar administratif lintas karyawan, bukan
   * riwayat pribadi (lihat komentar file di atas: file mentah + metadata
   * status review bukan konsumsi Karyawan).
   */
  async daftar(
    filter: {
      statusReview?: StatusReview;
      karyawanId?: number;
      bulan?: number;
      tahun?: number;
      cari?: string;
      halaman?: string;
      ukuranHalaman?: string;
    },
    aktor: AktorMcu,
  ) {
    this.akses.wajibPeran(aktor, UserRole.HC, UserRole.DOKTER, UserRole.ADMIN_DEPT, UserRole.KLINIK);

    // Filter bulan/tahun dipindah ke sini (dulu di frontend, cuma memfilter
    // baris yang sudah termuat) supaya tetap benar walau daftarnya dipaginate.
    const tahunEfektif = filter.tahun ?? (filter.bulan ? new Date().getUTCFullYear() : undefined);
    const rentangTanggal = tahunEfektif
      ? {
          gte: new Date(Date.UTC(tahunEfektif, filter.bulan ? filter.bulan - 1 : 0, 1)),
          lt: filter.bulan
            ? new Date(Date.UTC(tahunEfektif, filter.bulan, 1))
            : new Date(Date.UTC(tahunEfektif + 1, 0, 1)),
        }
      : undefined;

    // Akun Klinik hanya melihat hasil karyawan yang dijadwalkan di kliniknya.
    const klinikId = await this.akses.klinikLingkup(aktor);
    const departemenId = this.akses.saringDepartemen(await this.akses.departemenLingkup(aktor));

    const where = {
      ...(filter.statusReview ? { statusReview: filter.statusReview } : {}),
      ...(filter.karyawanId || filter.cari || klinikId !== null || departemenId !== undefined
        ? {
            jadwalMcu: {
              ...(klinikId !== null ? { klinikId } : {}),
              ...(departemenId !== undefined ? { departemenId } : {}),
              ...(filter.karyawanId ? { karyawanId: filter.karyawanId } : {}),
              ...(filter.cari
                ? {
                    OR: [
                      {
                        karyawan: {
                          OR: [
                            { nama: { contains: filter.cari, mode: 'insensitive' as const } },
                            { nik: { contains: filter.cari, mode: 'insensitive' as const } },
                          ],
                        },
                      },
                      { kodeMcu: { contains: filter.cari, mode: 'insensitive' as const } },
                    ],
                  }
                : {}),
            },
          }
        : {}),
      ...(rentangTanggal ? { tanggalUpload: rentangTanggal } : {}),
    };
    const param = paramHalaman(filter.halaman, filter.ukuranHalaman);

    const [data, total] = await Promise.all([
      this.prisma.hasilMcu.findMany({
        where,
        include: HASIL_INCLUDE,
        orderBy: { tanggalUpload: 'desc' },
        skip: param.skip,
        take: param.take,
      }),
      this.prisma.hasilMcu.count({ where }),
    ]);

    return hasilHalaman(data, total, param);
  }

  /** Jadwal yang sudah terlaksana tetapi hasilnya belum diupload. */
  async jadwalMenungguHasil(aktor: AktorMcu) {
    this.akses.wajibPeran(aktor, UserRole.HC, UserRole.DOKTER, UserRole.ADMIN_DEPT, UserRole.KLINIK);

    const klinikId = await this.akses.klinikLingkup(aktor);
    const departemenId = this.akses.saringDepartemen(await this.akses.departemenLingkup(aktor));

    return this.prisma.jadwalMcu.findMany({
      where: {
        ...(klinikId !== null ? { klinikId } : {}),
        ...(departemenId !== undefined ? { departemenId } : {}),
        hasilMcu: null,
        statusPendaftaran: {
          in: [StatusPendaftaran.DRAFT, StatusPendaftaran.TERKUNCI],
        },
        // Sudah lewat tanggal MCU, ATAU surat pengantarnya sudah dikirim ke
        // klinik (karyawan bisa datang lebih awal/tanggal bergeser).
        OR: [
          { tanggalMcu: { lte: hariIni() } },
          { suratPengantar: { status: StatusSuratPengantar.TERKIRIM } },
        ],
      },
      include: {
        karyawan: { select: { id: true, nik: true, nama: true } },
        departemen: { select: { id: true, namaDepartemen: true } },
        klinik: { select: { id: true, namaKlinik: true, terkoneksi: true } },
      },
      orderBy: { tanggalMcu: 'asc' },
    });
  }

  /** Fetch mentah tanpa gerbang role — pemanggil (mis. pathFile) wajib cek otorisasi sendiri. */
  async detail(id: number) {
    const hasil = await this.prisma.hasilMcu.findUnique({
      where: { id },
      include: HASIL_INCLUDE,
    });

    if (!hasil) {
      throw new NotFoundException('Hasil MCU tidak ditemukan');
    }

    return hasil;
  }

  /** Detail lengkap untuk tampilan admin — HANYA HC/Dokter/Admin Dept/Klinik. */
  async detailAdmin(id: number, aktor: AktorMcu) {
    this.akses.wajibPeran(aktor, UserRole.HC, UserRole.DOKTER, UserRole.ADMIN_DEPT, UserRole.KLINIK);

    const hasil = await this.detail(id);
    const klinikId = await this.akses.klinikLingkup(aktor);

    if (klinikId !== null && hasil.jadwalMcu.klinikId !== klinikId) {
      throw new NotFoundException('Hasil MCU tidak ditemukan');
    }

    if (this.akses.diLuarLingkup(await this.akses.departemenLingkup(aktor), hasil.jadwalMcu.departemenId)) {
      throw new NotFoundException('Hasil MCU tidak ditemukan');
    }

    return hasil;
  }

  /**
   * Riwayat hasil MCU milik akun Karyawan sendiri — cuma metadata (tanggal,
   * status review, nama file), TIDAK termasuk path file mentahnya. Untuk
   * unduh file pakai pathFile() yang juga cek kepemilikan.
   */
  async hasilSaya(aktor: AktorMcu, filter: { tahun?: number } = {}) {
    const karyawan = await this.akses.karyawanDariAkun(aktor);

    if (!karyawan) {
      throw new NotFoundException(
        'Akun ini belum tertaut ke data karyawan manapun',
      );
    }

    const rentang = filter.tahun
      ? {
          gte: new Date(Date.UTC(filter.tahun, 0, 1)),
          lt: new Date(Date.UTC(filter.tahun + 1, 0, 1)),
        }
      : undefined;

    return this.prisma.hasilMcu.findMany({
      where: {
        jadwalMcu: { karyawanId: karyawan.id },
        ...(rentang ? { tanggalUpload: rentang } : {}),
      },
      select: {
        id: true,
        tanggalUpload: true,
        statusReview: true,
        namaFileAsli: true,
        fileDihapusAt: true,
        jadwalMcu: { select: { tanggalMcu: true, kodeMcu: true, jenisMcu: true } },
      },
      orderBy: { tanggalUpload: 'desc' },
    });
  }

  /**
   * Upload hasil MCU oleh Klinik terkoneksi atau HC.
   * Retensi file dihitung 6 bulan sejak tanggal upload.
   */
  async unggah(jadwalId: number, file: Express.Multer.File, aktor: AktorMcu) {
    this.akses.wajibPeran(aktor, UserRole.HC, UserRole.KLINIK);

    const jadwal = await this.prisma.jadwalMcu.findUnique({
      where: { id: jadwalId },
      include: { karyawan: true, klinik: true, hasilMcu: true },
    });

    if (!jadwal) {
      throw new NotFoundException('Jadwal MCU tidak ditemukan');
    }

    if (jadwal.hasilMcu) {
      throw new BadRequestException(
        'Hasil MCU untuk jadwal ini sudah diupload',
      );
    }

    if (jadwal.statusPendaftaran === StatusPendaftaran.DIBATALKAN) {
      throw new BadRequestException('Jadwal MCU sudah dibatalkan');
    }

    // Klinik hanya boleh mengupload hasil untuk jadwal miliknya sendiri.
    const peran = this.akses.peranAktor(aktor);

    if (!peran.includes(UserRole.HC) && peran.includes(UserRole.KLINIK)) {
      const klinik = await this.akses.klinikDariAkun(aktor);

      if (!klinik || klinik.id !== jadwal.klinikId) {
        throw new ForbiddenException(
          'Klinik hanya dapat mengupload hasil MCU miliknya sendiri',
        );
      }
    }

    const path = this.berkas.simpan(file, 'hasil-mcu');
    const tanggalUpload = new Date();

    const hasil = await this.prisma.$transaction(async (tx) => {
      const dibuat = await tx.hasilMcu.create({
        data: {
          jadwalMcuId: jadwal.id,
          tanggalUpload,
          diunggahOlehId: aktor.id,
          tipePengunggah: this.akses.tipePengunggah(aktor),
          fileHasilMcu: path,
          namaFileAsli: file.originalname ?? null,
          statusReview: StatusReview.MENUNGGU,
          retensiHapusAt: tambahBulan(tanggalUpload, BULAN_RETENSI_DOKUMEN),
        },
        include: HASIL_INCLUDE,
      });

      await tx.jadwalMcu.update({
        where: { id: jadwal.id },
        data: { statusPendaftaran: StatusPendaftaran.SELESAI },
      });

      return dibuat;
    });

    // Dokter menerima notifikasi (in-app + WA ke nomor HP akun Dokter)
    // untuk mulai review.
    const pengunggah = jadwal.klinik?.namaKlinik && this.akses.punyaPeran(aktor, UserRole.KLINIK) && !this.akses.punyaPeran(aktor, UserRole.HC)
      ? `oleh ${jadwal.klinik.namaKlinik} `
      : '';
    await this.notifikasi.kirimBanyak(
      await this.notifikasi.untukPeran(UserRole.DOKTER, {
        tipe: TipeNotifikasiMcu.JADWAL_MCU,
        refTabel: 'hasil_mcu',
        refId: hasil.id,
        judul: `Hasil MCU siap direview: ${jadwal.karyawan.nama}`,
        pesan:
          `Hasil MCU atas nama ${jadwal.karyawan.nama} (NIK ${jadwal.karyawan.nik}) ` +
          `telah diupload ${pengunggah}dan menunggu review Dokter di menu Rekomendasi.`,
        waKeAkun: true,
        waAktif: true,
      }),
    );

    return hasil;
  }

  /** File MCU mentah hanya untuk petugas medis/MCU, bukan akun karyawan. */
  async pathFile(id: number, aktor: AktorMcu) {
    const hasil = await this.detail(id);
    this.akses.wajibBolehLihatFileMedis(aktor);

    if (hasil.fileDihapusAt) {
      throw new NotFoundException(
        'File sudah dihapus sesuai kebijakan retensi 6 bulan',
      );
    }

    await this.logAkses?.catat(aktor, 'HASIL_MCU', id, hasil.jadwalMcu.karyawan);

    return this.berkas.resolveAbsolut(hasil.fileHasilMcu);
  }

  /**
   * Hasil hanya boleh diubah/dihapus selama Dokter belum menerbitkan
   * rekomendasi. HC boleh semua; Klinik hanya hasil di jadwal kliniknya.
   */
  private async hasilBolehDiubah(id: number, aktor: AktorMcu) {
    this.akses.wajibPeran(aktor, UserRole.HC, UserRole.KLINIK);

    const hasil = await this.prisma.hasilMcu.findUnique({
      where: { id },
      include: { jadwalMcu: true, _count: { select: { rekomendasi: true } } },
    });
    if (!hasil) {
      throw new NotFoundException('Hasil MCU tidak ditemukan');
    }

    const peran = this.akses.peranAktor(aktor);
    if (!peran.includes(UserRole.HC)) {
      const klinik = await this.akses.klinikDariAkun(aktor);
      if (!klinik || klinik.id !== hasil.jadwalMcu.klinikId) {
        throw new ForbiddenException('Klinik hanya dapat mengubah hasil MCU miliknya sendiri');
      }
    }

    if (hasil._count.rekomendasi > 0) {
      throw new BadRequestException(
        'Hasil MCU sudah dibuatkan rekomendasi Dokter. Hapus rekomendasinya dulu bila hasil perlu diganti.',
      );
    }
    return hasil;
  }

  /** Ganti file hasil MCU yang salah upload (sebelum direkomendasikan Dokter). */
  async gantiFile(id: number, file: Express.Multer.File, aktor: AktorMcu) {
    const hasil = await this.hasilBolehDiubah(id, aktor);
    if (!file) {
      throw new BadRequestException('File hasil MCU wajib diupload');
    }

    const path = this.berkas.simpan(file, 'hasil-mcu');
    const tanggalUpload = new Date();
    const diperbarui = await this.prisma.hasilMcu.update({
      where: { id },
      data: {
        fileHasilMcu: path,
        namaFileAsli: file.originalname ?? null,
        tanggalUpload,
        diunggahOlehId: aktor.id,
        tipePengunggah: this.akses.tipePengunggah(aktor),
        statusReview: StatusReview.MENUNGGU,
        retensiHapusAt: tambahBulan(tanggalUpload, BULAN_RETENSI_DOKUMEN),
        fileDihapusAt: null,
      },
      include: HASIL_INCLUDE,
    });
    this.berkas.hapus(hasil.fileHasilMcu);
    return diperbarui;
  }

  /**
   * Hapus hasil MCU yang salah input. Jadwal dikembalikan ke status sebelum
   * hasil diupload (terkunci bila sudah lewat tanggal lock) agar bisa
   * diupload ulang.
   */
  async hapus(id: number, aktor: AktorMcu) {
    const hasil = await this.hasilBolehDiubah(id, aktor);
    const sudahLock = hasil.jadwalMcu.tanggalLock.getTime() <= Date.now();

    await this.prisma.$transaction([
      this.prisma.hasilMcu.delete({ where: { id } }),
      this.prisma.jadwalMcu.update({
        where: { id: hasil.jadwalMcuId },
        data: { statusPendaftaran: sudahLock ? StatusPendaftaran.TERKUNCI : StatusPendaftaran.DRAFT },
      }),
    ]);
    this.berkas.hapus(hasil.fileHasilMcu);
    return { message: 'Hasil MCU berhasil dihapus' };
  }

  /** Dokter menandai hasil sedang direview. */
  async tandaiDireview(id: number, aktor: AktorMcu) {
    this.akses.wajibPeran(aktor, UserRole.DOKTER, UserRole.HC);

    await this.detail(id);

    return this.prisma.hasilMcu.update({
      where: { id },
      data: { statusReview: StatusReview.DIREVIEW },
      include: HASIL_INCLUDE,
    });
  }
}
