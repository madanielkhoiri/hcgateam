// ==================================================
// FILE: backend/src/mcu/rekomendasi/mcu-rekomendasi.service.ts
// FUNGSI: Review Dokter, rekomendasi FIT/FU, surat rujukan FU,
//         dan penerusan rekomendasi ke Dept/Karyawan
// Referensi: Bagian 4.5 & 4.6 alur-workflow-mcu-periodik-v3.md
// ==================================================

import {
  BadRequestException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { IsArray, IsDateString, IsEnum, IsInt, IsOptional, IsString, MaxLength } from 'class-validator';
import {
  Prisma,
  StatusFollowUp,
  StatusRekomendasi,
  StatusReview,
  TipeNotifikasiMcu,
  UserRole,
} from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { hasilHalaman, paramHalaman } from '../../common/pagination.util';
import { McuAksesService } from '../common/mcu-akses.service';
import { AktorMcu } from '../common/mcu-aktor';
import { McuFileService } from '../common/mcu-file.service';
import { BULAN_RETENSI_DOKUMEN } from '../mcu.constants';
import { formatTanggalIndonesia, hariIni, selisihHari, tambahBulan, tanggalSaja } from '../mcu-date.util';
import { McuNotifikasiService } from '../notifikasi/mcu-notifikasi.service';
import { McuLogAksesService } from '../common/mcu-log-akses.service';

// ==================================================
// DTO
// ==================================================

export class SubmitRekomendasiDto {
  @IsEnum(StatusRekomendasi)
  status: StatusRekomendasi;

  @IsOptional()
  @IsString()
  catatanMedisTerbatas?: string;

  /**
   * Wajib bila status FU: nama penyakit/diagnosis yang membuat MCU ini Follow
   * Up (boleh beberapa, dipisah koma). Dipakai untuk rekap dashboard.
   */
  @IsOptional()
  @IsString()
  @MaxLength(300, { message: 'Nama penyakit maksimal 300 karakter' })
  penyakit?: string;

  /** Path file PDF rekomendasi hasil upload endpoint dokumen. */
  @IsOptional()
  @IsString()
  filePdfRekomendasi?: string;

  /** PDF rekomendasi Dokter tambahan (tanpa batas jumlah). */
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  filePdfTambahan?: string[];

  /** Wajib bila status FU: surat rujukan yang diterbitkan Dokter. */
  @IsOptional()
  @IsString()
  suratRujukanFu?: string;

  /** Wajib bila FU: rentang pelaksanaan Follow Up yang ditentukan Dokter. */
  @IsOptional()
  @IsDateString()
  fuMulai?: string;

  @IsOptional()
  @IsDateString()
  fuSampai?: string;

  /** Opsional untuk FIT: Certificate of Fitness (COF). */
  @IsOptional()
  @IsString()
  fileCof?: string;

  /** Opsional untuk FIT: Surat Keterangan (SUK). */
  @IsOptional()
  @IsString()
  fileSuk?: string;

  @IsOptional() @IsArray() @IsString({ each: true }) fileCofTambahan?: string[];
  @IsOptional() @IsArray() @IsString({ each: true }) fileSukTambahan?: string[];

  /** Dipakai saat review ulang hasil FU. */
  @IsOptional()
  @IsInt()
  hasilFollowUpAsalId?: number;
}

/** Koreksi rekomendasi: status FIT/FU tidak diubah di sini (hapus lalu submit ulang). */
export class UbahRekomendasiDto {
  @IsOptional()
  @IsString()
  catatanMedisTerbatas?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300, { message: 'Nama penyakit maksimal 300 karakter' })
  penyakit?: string;

  @IsOptional()
  @IsString()
  filePdfRekomendasi?: string;

  /** Daftar lengkap PDF tambahan (menggantikan daftar lama; file yang dibuang ikut dihapus). */
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  filePdfTambahan?: string[];

  @IsOptional()
  @IsString()
  suratRujukanFu?: string;

  @IsOptional()
  @IsString()
  fileCof?: string;

  @IsOptional()
  @IsString()
  fileSuk?: string;

  @IsOptional() @IsArray() @IsString({ each: true }) fileCofTambahan?: string[];
  @IsOptional() @IsArray() @IsString({ each: true }) fileSukTambahan?: string[];

  /** Koreksi rentang pelaksanaan FU (hanya rekomendasi Follow Up). */
  @IsOptional()
  @IsDateString()
  fuMulai?: string;

  @IsOptional()
  @IsDateString()
  fuSampai?: string;
}

/** Validasi rentang FU dari Dokter: mulai >= hari ini, sampai >= mulai. */
/** Label status rekomendasi untuk judul notifikasi. */
export function labelRekomendasi(status: StatusRekomendasi): string {
  if (status === StatusRekomendasi.FIT) return 'FIT';
  if (status === StatusRekomendasi.UNFIT) return 'UNFIT';
  return 'Follow Up';
}

/** Pesan ke karyawan sesuai keputusan Dokter (tanpa catatan medis). */
function pesanKaryawan(status: StatusRekomendasi, teksRentangFu: string): string {
  if (status === StatusRekomendasi.FIT) {
    return 'Anda dinyatakan FIT. Proses dilanjutkan ke pendaftaran induksi ulang K3.';
  }
  if (status === StatusRekomendasi.UNFIT) {
    return 'Berdasarkan hasil MCU, Dokter menyatakan Anda belum layak bekerja (UNFIT). ' +
      'Untuk sementara Anda tidak diperkenankan bekerja; HC akan menghubungi Anda untuk tindak lanjut.';
  }
  return 'Anda perlu menjalani Follow Up. Surat rujukan dari Dokter sudah tersedia. ' +
    (teksRentangFu
      ? `Follow Up dilaksanakan ${teksRentangFu}; jadwal & klinik akan diajukan Admin Dept Anda.`
      : 'Jadwal & klinik Follow Up akan diajukan Admin Dept Anda sesuai rentang dari Dokter.');
}

export function rentangFuValid(mulaiTeks?: string, sampaiTeks?: string, cekMulai = true) {
  if (!mulaiTeks || !sampaiTeks) {
    throw new BadRequestException(
      'Rentang waktu Follow Up (dari tanggal - sampai tanggal) wajib ditentukan Dokter',
    );
  }
  const mulai = tanggalSaja(mulaiTeks);
  const sampai = tanggalSaja(sampaiTeks);
  if (cekMulai && selisihHari(hariIni(), mulai) < 0) {
    throw new BadRequestException('Tanggal mulai Follow Up tidak boleh sebelum hari ini');
  }
  if (selisihHari(mulai, sampai) < 0) {
    throw new BadRequestException('Tanggal akhir Follow Up tidak boleh sebelum tanggal mulai');
  }
  return { mulai, sampai, hari: selisihHari(mulai, sampai) + 1 };
}

const REKOMENDASI_INCLUDE = {
  hasilMcu: {
    include: {
      jadwalMcu: {
        include: {
          karyawan: {
            select: {
              id: true,
              nik: true,
              nama: true,
              email: true,
              akunId: true,
              departemenId: true,
            },
          },
          departemen: {
            select: {
              id: true,
              namaDepartemen: true,
              adminAkunId: true,
              adminAkun: { select: { id: true, email: true } },
            },
          },
        },
      },
    },
  },
  dokter: { select: { id: true, name: true } },
  followUp: {
    select: {
      id: true,
      status: true,
      batasWaktuFu: true,
      tanggalPilihanKaryawan: true,
      siklusKe: true,
    },
  },
  induksiUlang: { select: { id: true, status: true } },
} satisfies Prisma.RekomendasiMcuInclude;

/** Rapikan spasi berlebih supaya rekap tidak memecah penyakit yang sama karena ketikan. */
function rapikanPenyakit(nilai?: string): string {
  return (nilai ?? '').replace(/\s+/g, ' ').trim();
}

@Injectable()
export class McuRekomendasiService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly akses: McuAksesService,
    private readonly berkas: McuFileService,
    private readonly notifikasi: McuNotifikasiService,
    @Optional() private readonly logAkses?: McuLogAksesService,
  ) {}

  /**
   * Nama penyakit = data medis: hanya HC & Dokter. Peran lain (mis. Admin
   * Dept) tetap melihat status FIT/FU tapi kolom penyakit dikosongkan.
   */
  private saringPenyakit<T extends { penyakit: string | null }>(
    baris: T,
    aktor: AktorMcu,
  ): T {
    return this.akses.punyaPeran(aktor, UserRole.HC, UserRole.DOKTER)
      ? baris
      : { ...baris, penyakit: null };
  }

  /**
   * Daftar administratif (termasuk catatan medis lengkap) — HANYA HC,
   * Dokter, Admin Dept. Karyawan lihat rekomendasi lewat rekomendasiKaryawan()
   * (/rekomendasi/saya) yang sudah membatasi field & cuma yang sudah
   * diteruskan — bukan lewat daftar ini.
   */
  async daftar(
    filter: {
      status?: StatusRekomendasi;
      karyawanId?: number;
      belumDiteruskan?: boolean;
      bulan?: number;
      tahun?: number;
      cari?: string;
      halaman?: string;
      ukuranHalaman?: string;
    },
    aktor: AktorMcu,
  ) {
    this.akses.wajibPeran(aktor, UserRole.HC, UserRole.DOKTER, UserRole.ADMIN_DEPT);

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

    const departemenId = this.akses.saringDepartemen(await this.akses.departemenLingkup(aktor));

    const where = {
      ...(filter.status ? { status: filter.status } : {}),
      ...(filter.karyawanId || filter.cari || departemenId !== undefined
        ? {
            hasilMcu: {
              jadwalMcu: {
                ...(departemenId !== undefined ? { departemenId } : {}),
                ...(filter.karyawanId ? { karyawanId: filter.karyawanId } : {}),
                ...(filter.cari
                  ? {
                      karyawan: {
                        OR: [
                          { nama: { contains: filter.cari, mode: 'insensitive' as const } },
                          { nik: { contains: filter.cari, mode: 'insensitive' as const } },
                        ],
                      },
                    }
                  : {}),
              },
            },
          }
        : {}),
      ...(filter.belumDiteruskan ? { diteruskanKeKaryawanAt: null } : {}),
      ...(rentangTanggal ? { tanggalSubmit: rentangTanggal } : {}),
    };
    const param = paramHalaman(filter.halaman, filter.ukuranHalaman);

    const [data, total] = await Promise.all([
      this.prisma.rekomendasiMcu.findMany({
        where,
        include: REKOMENDASI_INCLUDE,
        orderBy: { tanggalSubmit: 'desc' },
        skip: param.skip,
        take: param.take,
      }),
      this.prisma.rekomendasiMcu.count({ where }),
    ]);

    return hasilHalaman(
      data.map((item) => this.saringPenyakit(item, aktor)),
      total,
      param,
    );
  }

  /** Fetch mentah tanpa gerbang role — pemanggil (mis. pathSuratRujukan) wajib cek otorisasi sendiri. */
  async detail(id: number) {
    const rekomendasi = await this.prisma.rekomendasiMcu.findUnique({
      where: { id },
      include: REKOMENDASI_INCLUDE,
    });

    if (!rekomendasi) {
      throw new NotFoundException('Rekomendasi tidak ditemukan');
    }

    return rekomendasi;
  }

  /** Detail lengkap (termasuk catatan medis) untuk tampilan admin — HANYA HC/Dokter/Admin Dept. */
  async detailAdmin(id: number, aktor: AktorMcu) {
    this.akses.wajibPeran(aktor, UserRole.HC, UserRole.DOKTER, UserRole.ADMIN_DEPT);

    const rekomendasi = await this.detail(id);
    if (
      this.akses.diLuarLingkup(
        await this.akses.departemenLingkup(aktor),
        rekomendasi.hasilMcu.jadwalMcu.departemenId,
      )
    ) {
      throw new NotFoundException('Rekomendasi tidak ditemukan');
    }

    return this.saringPenyakit(rekomendasi, aktor);
  }

  /** Antrean hasil MCU yang menunggu keputusan Dokter. */
  async antreanReview(aktor: AktorMcu) {
    this.akses.wajibPeran(aktor, UserRole.HC, UserRole.DOKTER);

    return this.prisma.hasilMcu.findMany({
      where: {
        statusReview: { in: [StatusReview.MENUNGGU, StatusReview.DIREVIEW] },
      },
      include: {
        jadwalMcu: {
          include: {
            karyawan: { select: { id: true, nik: true, nama: true } },
            departemen: { select: { id: true, namaDepartemen: true } },
          },
        },
      },
      orderBy: { tanggalUpload: 'asc' },
    });
  }

  /**
   * Dokter submit rekomendasi FIT, Follow Up, atau UNFIT (tidak layak bekerja).
   * Bila FU, surat rujukan Dokter wajib dilampirkan dan
   * record FOLLOW_UP otomatis dibuat; pembiayaan kemudian ditentukan HC.
   */
  async submit(hasilMcuId: number, dto: SubmitRekomendasiDto, aktor: AktorMcu) {
    this.akses.wajibPeran(aktor, UserRole.DOKTER);

    const hasil = await this.prisma.hasilMcu.findUnique({
      where: { id: hasilMcuId },
      include: {
        jadwalMcu: { include: { karyawan: true, departemen: true } },
        rekomendasi: { orderBy: { siklusKe: 'desc' }, take: 1 },
      },
    });

    if (!hasil) {
      throw new NotFoundException('Hasil MCU tidak ditemukan');
    }
    await this.akses.wajibBukanMilikSendiri(aktor, hasil.jadwalMcu.karyawanId, 'Dokter lain');

    // PDF rekomendasi Dokter opsional untuk FIT maupun Follow Up.
    if (dto.status === StatusRekomendasi.FOLLOW_UP && !dto.suratRujukanFu) {
      throw new BadRequestException(
        'Surat rujukan FU wajib diterbitkan Dokter untuk rekomendasi Follow Up',
      );
    }

    const penyakit = rapikanPenyakit(dto.penyakit);

    if (dto.status === StatusRekomendasi.FOLLOW_UP && !penyakit) {
      throw new BadRequestException(
        'Nama penyakit wajib diisi Dokter untuk rekomendasi Follow Up',
      );
    }
    if (dto.status === StatusRekomendasi.UNFIT && !penyakit) {
      throw new BadRequestException(
        'Diagnosis / alasan UNFIT wajib diisi Dokter',
      );
    }

    const rentangFu =
      dto.status === StatusRekomendasi.FOLLOW_UP ? rentangFuValid(dto.fuMulai, dto.fuSampai) : null;

    const siklusKe = (hasil.rekomendasi[0]?.siklusKe ?? 0) + 1;
    const sekarang = new Date();

    const rekomendasi = await this.prisma.$transaction(async (tx) => {
      const dibuat = await tx.rekomendasiMcu.create({
        data: {
          hasilMcuId: hasil.id,
          hasilFollowUpAsalId: dto.hasilFollowUpAsalId ?? null,
          dokterId: aktor.id,
          status: dto.status,
          catatanMedisTerbatas: dto.catatanMedisTerbatas?.trim() || null,
          penyakit: dto.status === StatusRekomendasi.FIT ? null : penyakit,
          filePdfRekomendasi: dto.filePdfRekomendasi ?? null,
          filePdfTambahan: (dto.filePdfTambahan ?? []).filter(Boolean),
          suratRujukanFu: dto.suratRujukanFu ?? null,
          // COF & SUK hanya untuk FIT (opsional).
          fileCof: dto.status === StatusRekomendasi.FIT ? (dto.fileCof ?? null) : null,
          fileSuk: dto.status === StatusRekomendasi.FIT ? (dto.fileSuk ?? null) : null,
          fileCofTambahan: dto.status === StatusRekomendasi.FIT ? (dto.fileCofTambahan ?? []) : [],
          fileSukTambahan: dto.status === StatusRekomendasi.FIT ? (dto.fileSukTambahan ?? []) : [],
          nomorSuratRujukan:
            dto.status === StatusRekomendasi.FOLLOW_UP
              ? this.nomorSuratRujukan(hasil.jadwalMcu.karyawan.nik, siklusKe)
              : null,
          siklusKe,
          tanggalSubmit: sekarang,
          retensiHapusAt: tambahBulan(sekarang, BULAN_RETENSI_DOKUMEN),
          // Rekomendasi langsung diteruskan ke karyawan bersangkutan (tanpa menunggu Admin Dept).
          diteruskanKeDeptAt: sekarang,
          diteruskanKeKaryawanAt: sekarang,
          diteruskanOlehId: aktor.id,
        },
        include: REKOMENDASI_INCLUDE,
      });

      await tx.hasilMcu.update({
        where: { id: hasil.id },
        data: { statusReview: StatusReview.SELESAI },
      });

      // Hasil FU yang direview ulang ikut ditandai selesai.
      if (dto.hasilFollowUpAsalId) {
        const hasilFu = await tx.hasilFollowUp.update({
          where: { id: dto.hasilFollowUpAsalId },
          data: { statusReview: StatusReview.SELESAI },
          select: { followUpId: true },
        });

        // FIT / UNFIT menutup siklus FU asal; masih FU berarti loop berlanjut.
        if (dto.status !== StatusRekomendasi.FOLLOW_UP) {
          await tx.followUp.update({
            where: { id: hasilFu.followUpId },
            data: { status: StatusFollowUp.SELESAI, ditutupAt: sekarang },
          });
        }
      }

      // Rekomendasi FU langsung melahirkan record Follow Up.
      if (dto.status === StatusRekomendasi.FOLLOW_UP) {
        await tx.followUp.create({
          data: {
            rekomendasiId: dibuat.id,
            karyawanId: hasil.jadwalMcu.karyawanId,
            status: StatusFollowUp.MENUNGGU_TANGGAL,
            siklusKe,
            // Rentang pelaksanaan ditentukan Dokter; Admin Dept mengajukan
            // tanggal & klinik di dalam rentang ini.
            tanggalMulaiFu: rentangFu?.mulai ?? null,
            batasWaktuFu: rentangFu?.sampai ?? null,
            ditetapkanOlehHcId: aktor.id,
            ditetapkanAt: sekarang,
          },
        });
      }

      return dibuat;
    });

    // Visibilitas rekomendasi: HC dan Admin Dept (Bagian 4.5 poin 5).
    const label = labelRekomendasi(dto.status);
    const teksRentang = rentangFu
      ? `${formatTanggalIndonesia(rentangFu.mulai)} s/d ${formatTanggalIndonesia(rentangFu.sampai)} (${rentangFu.hari} hari)`
      : '';
    const isi = {
      tipe: TipeNotifikasiMcu.REKOMENDASI_FIT_FU,
      refTabel: 'rekomendasi_mcu',
      refId: rekomendasi.id,
      judul: `Rekomendasi ${label}: ${hasil.jadwalMcu.karyawan.nama}`,
      pesan:
        `Dokter menerbitkan rekomendasi ${label} untuk ` +
        `${hasil.jadwalMcu.karyawan.nama} (NIK ${hasil.jadwalMcu.karyawan.nik}).` +
        (dto.status === StatusRekomendasi.FOLLOW_UP
          ? ` Surat rujukan FU sudah tersedia. Follow Up dilaksanakan ${teksRentang}; ` +
            'Admin Dept mohon mengajukan tanggal & klinik FU di menu Follow Up.'
          : dto.status === StatusRekomendasi.UNFIT
            ? ' Karyawan dinyatakan tidak layak bekerja dan otomatis masuk daftar Tidak Boleh Bekerja. ' +
              'Mohon tindak lanjut HC.'
            : ' Silakan lanjutkan pengajuan induksi ulang.'),
    };

    const target = [
      ...(await this.notifikasi.penerimaPeran(UserRole.HC)),
      ...(await this.notifikasi.penerimaAdminDept(hasil.jadwalMcu.departemen.namaDepartemen)).map(
        // Admin Dept menerima WA ke nomor HP akunnya untuk menindaklanjuti.
        (item) => ({ ...item, waKeAkun: true }),
      ),
    ].filter((item) => item.penerimaId);

    await this.notifikasi.kirimBanyak(
      target.flatMap((item) =>
        this.notifikasi.duaKanal({
          ...isi,
          ...item,
          waAktif: 'waKeAkun' in item && Boolean(item.waKeAkun),
        }),
      ),
    );

    // Karyawan bersangkutan langsung menerima hasilnya (in-app + WA Fonnte).
    if (hasil.jadwalMcu.karyawan.akunId) {
      await this.notifikasi.kirimBanyak(
        this.notifikasi.duaKanal({
          tipe: TipeNotifikasiMcu.REKOMENDASI_FIT_FU,
          refTabel: 'rekomendasi_mcu',
          refId: rekomendasi.id,
          judul: `Hasil MCU Anda: ${label}`,
          pesan: pesanKaryawan(dto.status, teksRentang),
          penerimaId: hasil.jadwalMcu.karyawan.akunId,
          penerimaEmail: null,
        }),
      );
    }

    return rekomendasi;
  }

  /**
   * Rekomendasi hanya boleh dikoreksi/dihapus oleh Dokter atau HC, dan
   * hanya siklus terakhir (rekomendasi lama yang sudah dilanjutkan siklus
   * berikutnya tidak boleh diubah).
   */
  private async rekomendasiBolehDiubah(id: number, aktor: AktorMcu) {
    this.akses.wajibPeran(aktor, UserRole.DOKTER, UserRole.HC);

    const rekomendasi = await this.prisma.rekomendasiMcu.findUnique({
      where: { id },
      include: {
        followUp: { include: { _count: { select: { hasilFollowUp: true } } } },
        induksiUlang: { select: { id: true } },
        hasilMcu: { select: { jadwalMcu: { select: { karyawanId: true } } } },
      },
    });
    if (!rekomendasi) {
      throw new NotFoundException('Rekomendasi tidak ditemukan');
    }
    await this.akses.wajibBukanMilikSendiri(aktor, rekomendasi.hasilMcu.jadwalMcu.karyawanId, 'Dokter lain');

    const lebihBaru = await this.prisma.rekomendasiMcu.count({
      where: { hasilMcuId: rekomendasi.hasilMcuId, siklusKe: { gt: rekomendasi.siklusKe } },
    });
    if (lebihBaru > 0) {
      throw new BadRequestException(
        'Rekomendasi ini sudah dilanjutkan ke siklus berikutnya, tidak dapat diubah atau dihapus',
      );
    }
    return rekomendasi;
  }

  /** Koreksi isi rekomendasi (catatan, penyakit, PDF, surat rujukan). */
  async ubah(id: number, dto: UbahRekomendasiDto, aktor: AktorMcu) {
    const rekomendasi = await this.rekomendasiBolehDiubah(id, aktor);
    const fu = rekomendasi.status === StatusRekomendasi.FOLLOW_UP;
    const fit = rekomendasi.status === StatusRekomendasi.FIT;
    // Penyakit / diagnosis wajib untuk Follow Up maupun UNFIT.
    const wajibPenyakit = !fit;

    if (dto.filePdfRekomendasi !== undefined && !dto.filePdfRekomendasi) {
      throw new BadRequestException('PDF rekomendasi Dokter tidak boleh dikosongkan');
    }
    if (fu && dto.suratRujukanFu !== undefined && !dto.suratRujukanFu) {
      throw new BadRequestException('Surat rujukan FU tidak boleh dikosongkan');
    }
    const penyakit = dto.penyakit !== undefined ? rapikanPenyakit(dto.penyakit) : undefined;
    if (wajibPenyakit && penyakit !== undefined && !penyakit) {
      throw new BadRequestException(
        fu ? 'Nama penyakit wajib diisi untuk rekomendasi Follow Up' : 'Diagnosis / alasan UNFIT wajib diisi',
      );
    }

    // Koreksi rentang FU oleh Dokter/HC selama hasil FU belum masuk.
    if (fu && (dto.fuMulai || dto.fuSampai) && rekomendasi.followUp) {
      if (rekomendasi.followUp._count.hasilFollowUp > 0) {
        throw new BadRequestException('Hasil Follow Up sudah diupload, rentang FU tidak dapat diubah');
      }
      const rentang = rentangFuValid(
        dto.fuMulai ?? rekomendasi.followUp.tanggalMulaiFu?.toISOString().slice(0, 10),
        dto.fuSampai ?? rekomendasi.followUp.batasWaktuFu?.toISOString().slice(0, 10),
        Boolean(dto.fuMulai),
      );
      await this.prisma.followUp.update({
        where: { id: rekomendasi.followUp.id },
        data: {
          tanggalMulaiFu: rentang.mulai,
          batasWaktuFu: rentang.sampai,
          ditetapkanOlehHcId: aktor.id,
          ditetapkanAt: new Date(),
        },
      });
    }

    const diperbarui = await this.prisma.rekomendasiMcu.update({
      where: { id },
      data: {
        ...(dto.catatanMedisTerbatas !== undefined ? { catatanMedisTerbatas: dto.catatanMedisTerbatas.trim() || null } : {}),
        ...(wajibPenyakit && penyakit !== undefined ? { penyakit } : {}),
        ...(dto.filePdfRekomendasi ? { filePdfRekomendasi: dto.filePdfRekomendasi } : {}),
        ...(dto.filePdfTambahan !== undefined ? { filePdfTambahan: dto.filePdfTambahan.filter(Boolean) } : {}),
        ...(fu && dto.suratRujukanFu ? { suratRujukanFu: dto.suratRujukanFu } : {}),
        ...(fit && dto.fileCof ? { fileCof: dto.fileCof } : {}),
        ...(fit && dto.fileSuk ? { fileSuk: dto.fileSuk } : {}),
        ...(fit && dto.fileCofTambahan !== undefined ? { fileCofTambahan: dto.fileCofTambahan } : {}),
        ...(fit && dto.fileSukTambahan !== undefined ? { fileSukTambahan: dto.fileSukTambahan } : {}),
      },
      include: REKOMENDASI_INCLUDE,
    });

    // Berkas lama yang diganti dibuang.
    if (dto.filePdfRekomendasi && dto.filePdfRekomendasi !== rekomendasi.filePdfRekomendasi) {
      this.berkas.hapus(rekomendasi.filePdfRekomendasi);
    }
    if (dto.filePdfTambahan !== undefined) {
      const tetap = new Set(dto.filePdfTambahan);
      for (const lama of rekomendasi.filePdfTambahan ?? []) {
        if (!tetap.has(lama)) this.berkas.hapus(lama);
      }
    }
    if (fu && dto.suratRujukanFu && dto.suratRujukanFu !== rekomendasi.suratRujukanFu) {
      this.berkas.hapus(rekomendasi.suratRujukanFu);
    }
    if (fit && dto.fileCof && dto.fileCof !== rekomendasi.fileCof) {
      this.berkas.hapus(rekomendasi.fileCof);
    }
    if (fit && dto.fileSuk && dto.fileSuk !== rekomendasi.fileSuk) {
      this.berkas.hapus(rekomendasi.fileSuk);
    }
    if (fit && dto.fileCofTambahan !== undefined) for (const lama of rekomendasi.fileCofTambahan) if (!dto.fileCofTambahan.includes(lama)) this.berkas.hapus(lama);
    if (fit && dto.fileSukTambahan !== undefined) for (const lama of rekomendasi.fileSukTambahan) if (!dto.fileSukTambahan.includes(lama)) this.berkas.hapus(lama);
    return this.saringPenyakit(diperbarui, aktor);
  }

  /**
   * Hapus rekomendasi yang salah (mis. salah pilih FIT/FU). Hasil MCU / hasil
   * FU asal kembali ke antrean review Dokter. Ditolak bila tahap berikutnya
   * sudah berjalan: hasil Follow Up sudah diupload atau induksi ulang sudah
   * didaftarkan.
   */
  async hapus(id: number, aktor: AktorMcu) {
    const rekomendasi = await this.rekomendasiBolehDiubah(id, aktor);

    if (rekomendasi.followUp && rekomendasi.followUp._count.hasilFollowUp > 0) {
      throw new BadRequestException(
        'Hasil Follow Up untuk rekomendasi ini sudah diupload. Hapus hasil Follow Up dulu.',
      );
    }
    if (rekomendasi.induksiUlang) {
      throw new BadRequestException(
        'Induksi ulang untuk rekomendasi ini sudah didaftarkan. Hapus pendaftaran induksi dulu.',
      );
    }

    await this.prisma.$transaction(async (tx) => {
      if (rekomendasi.followUp) {
        await tx.followUp.delete({ where: { id: rekomendasi.followUp.id } });
      }
      await tx.rekomendasiMcu.delete({ where: { id } });

      if (rekomendasi.hasilFollowUpAsalId) {
        // Rekomendasi hasil review ulang FU: hasil FU kembali menunggu review,
        // dan Follow Up asal yang sempat ditutup (FIT) dibuka lagi.
        const hasilFu = await tx.hasilFollowUp.update({
          where: { id: rekomendasi.hasilFollowUpAsalId },
          data: { statusReview: StatusReview.MENUNGGU },
          select: { followUpId: true },
        });
        if (rekomendasi.status !== StatusRekomendasi.FOLLOW_UP) {
          await tx.followUp.update({
            where: { id: hasilFu.followUpId },
            data: { status: StatusFollowUp.TERLAKSANA, ditutupAt: null },
          });
        }
      } else {
        await tx.hasilMcu.update({
          where: { id: rekomendasi.hasilMcuId },
          data: { statusReview: StatusReview.MENUNGGU },
        });
      }
    });

    this.berkas.hapus(rekomendasi.filePdfRekomendasi);
    for (const path of rekomendasi.filePdfTambahan ?? []) this.berkas.hapus(path);
    this.berkas.hapus(rekomendasi.suratRujukanFu);
    this.berkas.hapus(rekomendasi.fileCof);
    this.berkas.hapus(rekomendasi.fileSuk);
    this.berkas.hapusBanyak([...rekomendasi.fileCofTambahan, ...rekomendasi.fileSukTambahan]);
    return { message: 'Rekomendasi berhasil dihapus. Hasil kembali ke antrean review Dokter.' };
  }

  /**
   * Admin Dept meneruskan rekomendasi ke karyawan.
   * Karyawan hanya melihat status FIT/FU, bukan catatan medis lengkap.
   */
  async teruskanKeKaryawan(id: number, aktor: AktorMcu) {
    this.akses.wajibPeran(aktor, UserRole.ADMIN_DEPT, UserRole.HC);

    const rekomendasi = await this.detail(id);
    const karyawan = rekomendasi.hasilMcu.jadwalMcu.karyawan;

    await this.akses.wajibDepartemenSendiri(aktor, karyawan.departemenId);

    if (rekomendasi.diteruskanKeKaryawanAt) {
      throw new BadRequestException(
        'Rekomendasi ini sudah diteruskan ke karyawan',
      );
    }

    const sekarang = new Date();

    const diperbarui = await this.prisma.rekomendasiMcu.update({
      where: { id },
      data: {
        diteruskanKeDeptAt: rekomendasi.diteruskanKeDeptAt ?? sekarang,
        diteruskanKeKaryawanAt: sekarang,
        diteruskanOlehId: aktor.id,
      },
      include: REKOMENDASI_INCLUDE,
    });

    await this.notifikasi.kirimBanyak(
      this.notifikasi.duaKanal({
        tipe: TipeNotifikasiMcu.REKOMENDASI_FIT_FU,
        refTabel: 'rekomendasi_mcu',
        refId: diperbarui.id,
        judul: `Hasil MCU Anda: ${labelRekomendasi(diperbarui.status)}`,
        pesan: pesanKaryawan(diperbarui.status, ''),
        penerimaId: karyawan.akunId,
        penerimaEmail: karyawan.email,
      }),
    );

    return this.saringPenyakit(diperbarui, aktor);
  }

  /**
   * Rekomendasi milik karyawan sendiri: status, catatan rekomendasi Dokter &
   * PDF rekomendasi. Nama penyakit/diagnosis tetap hanya untuk HC & Dokter.
   */
  async rekomendasiKaryawan(aktor: AktorMcu) {
    const karyawan = await this.akses.karyawanDariAkun(aktor);

    if (!karyawan) {
      throw new NotFoundException(
        'Akun ini belum tertaut ke data karyawan manapun',
      );
    }

    const daftar = await this.prisma.rekomendasiMcu.findMany({
      where: {
        hasilMcu: { jadwalMcu: { karyawanId: karyawan.id } },
        diteruskanKeKaryawanAt: { not: null },
      },
      select: {
        id: true,
        status: true,
        siklusKe: true,
        tanggalSubmit: true,
        diteruskanKeKaryawanAt: true,
        catatanMedisTerbatas: true,
        filePdfRekomendasi: true,
        filePdfTambahan: true,
        dokter: { select: { id: true, name: true } },
        suratRujukanFu: true,
        fileCof: true,
        fileSuk: true,
        fileCofTambahan: true,
        fileSukTambahan: true,
        nomorSuratRujukan: true,
        followUp: {
          select: {
            id: true,
            status: true,
            batasWaktuFu: true,
            tanggalPilihanKaryawan: true,
          },
        },
        hasilMcu: {
          select: {
            jadwalMcu: { select: { tanggalMcu: true, kodeMcu: true, jenisMcu: true } },
          },
        },
      },
      orderBy: { tanggalSubmit: 'desc' },
    });

    return { karyawan, rekomendasi: daftar };
  }

  /** Buka surat rujukan FU; boleh diakses karyawan pemiliknya. */
  async pathSuratRujukan(id: number, aktor: AktorMcu) {
    const rekomendasi = await this.detail(id);

    if (!rekomendasi.suratRujukanFu) {
      throw new NotFoundException(
        'Rekomendasi ini tidak memiliki surat rujukan',
      );
    }

    const peran = this.akses.peranAktor(aktor);
    const petugas: UserRole[] = [
      UserRole.HC,
      UserRole.DOKTER,
      UserRole.ADMIN_DEPT,
    ];
    const bolehLintas = peran.some((item) => petugas.includes(item));

    if (!bolehLintas) {
      const karyawan = await this.akses.karyawanDariAkun(aktor);

      if (karyawan?.id !== rekomendasi.hasilMcu.jadwalMcu.karyawanId) {
        throw new NotFoundException('Surat rujukan tidak ditemukan');
      }
    }

    await this.logAkses?.catat(aktor, 'SURAT_RUJUKAN', id, rekomendasi.hasilMcu.jadwalMcu.karyawan);

    return this.berkas.resolveAbsolut(rekomendasi.suratRujukanFu);
  }

  /**
   * Buka berkas pendukung rekomendasi: PDF rekomendasi Dokter (utama &
   * tambahan), COF & SUK - petugas + karyawan pemiliknya.
   */
  async pathBerkas(id: number, jenis: string, aktor: AktorMcu) {
    const PETA = {
      rekomendasi: { kolom: 'filePdfRekomendasi', log: 'PDF_REKOMENDASI', label: 'PDF rekomendasi' },
      cof: { kolom: 'fileCof', log: 'COF', label: 'COF' },
      suk: { kolom: 'fileSuk', log: 'SUK', label: 'SUK' },
    } as const;
    // PDF tambahan: rekomendasi-2, rekomendasi-3, ... (urutan setelah PDF utama).
    const tambahan = /^(rekomendasi|cof|suk)-(\d+)$/.exec(jenis);
    const pilihan = tambahan ? PETA[tambahan[1] as keyof typeof PETA] : PETA[jenis as keyof typeof PETA];
    if (!pilihan) {
      throw new NotFoundException('Jenis berkas tidak dikenal');
    }

    const rekomendasi = await this.detail(id);
    const path = tambahan
      ? tambahan[1] === 'rekomendasi'
        ? (rekomendasi.filePdfTambahan ?? [])[Number(tambahan[2]) - 2]
        : (tambahan[1] === 'cof' ? rekomendasi.fileCofTambahan : rekomendasi.fileSukTambahan)[Number(tambahan[2]) - 2]
      : rekomendasi[pilihan.kolom];
    if (!path) {
      throw new NotFoundException(`Rekomendasi ini tidak memiliki ${pilihan.label}`);
    }

    const petugas = this.akses.punyaPeran(aktor, UserRole.HC, UserRole.DOKTER, UserRole.SHE, UserRole.ADMIN_DEPT);
    if (petugas) {
      const lingkup = await this.akses.departemenLingkup(aktor);
      if (this.akses.diLuarLingkup(lingkup, rekomendasi.hasilMcu.jadwalMcu.departemenId)) {
        throw new NotFoundException('Berkas tidak ditemukan');
      }
    } else {
      const karyawan = await this.akses.karyawanDariAkun(aktor);
      if (
        karyawan?.id !== rekomendasi.hasilMcu.jadwalMcu.karyawanId ||
        !rekomendasi.diteruskanKeKaryawanAt
      ) {
        throw new NotFoundException('Berkas tidak ditemukan');
      }
    }

    await this.logAkses?.catat(aktor, pilihan.log, id, rekomendasi.hasilMcu.jadwalMcu.karyawan);

    return this.berkas.resolveAbsolut(path);
  }

  private nomorSuratRujukan(nik: string, siklus: number): string {
    const tahun = new Date().getUTCFullYear();
    return `RJK/${nik}/${siklus}/${tahun}`;
  }
}
