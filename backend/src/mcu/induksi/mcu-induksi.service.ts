// ==================================================
// FILE: backend/src/mcu/induksi/mcu-induksi.service.ts
// FUNGSI: Pengajuan, persetujuan & pelaksanaan induksi ulang setelah FIT
// Referensi: Bagian 4.10 alur-workflow-mcu-periodik-v3.md
// Alur: Rekom FIT -> Admin Dept ajukan jadwal (+lampiran)
//       -> SHE setujui / tolak (WA ke Admin Dept)
//       -> Admin Dept upload bukti pelaksanaan
//       -> SHE setujui (SELESAI, masa berlaku MCU baru) / tolak (upload ulang).
// HC dapat bertindak sebagai cadangan di setiap langkah.
// ==================================================

import {
  BadRequestException,
  ForbiddenException,
  Optional,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ArrayMinSize, IsArray, IsDateString, IsInt, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';
import { Type } from 'class-transformer';
import { extname } from 'node:path';
import {
  Prisma,
  StatusInduksiUlang,
  StatusKerja,
  StatusKesehatanDirumahkan,
  StatusRekomendasi,
  TipeNotifikasiMcu,
  UserRole,
} from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { McuAksesService } from '../common/mcu-akses.service';
import { AktorMcu } from '../common/mcu-aktor';
import { McuFileService } from '../common/mcu-file.service';
import { McuLogAksesService } from '../common/mcu-log-akses.service';
import { formatTanggalIndonesia, hariIni, tambahHari, tanggalSaja } from '../mcu-date.util';
import { McuKaryawanService } from '../karyawan/mcu-karyawan.service';
import { McuNotifikasiService, TargetNotifikasi } from '../notifikasi/mcu-notifikasi.service';

// ==================================================
// DTO
// ==================================================

export class DaftarInduksiDto {
  /** Tanggal pelaksanaan yang diajukan Admin Dept (disetujui/ditolak SHE). */
  @IsDateString()
  tanggalPelaksanaan: string;

  @IsOptional()
  @IsString()
  catatan?: string;

  /** Lampiran pengajuan (opsional), path hasil upload /mcu/dokumen/induksi-ulang. */
  @IsOptional()
  @IsString()
  fileLampiran?: string;

  @IsOptional() @IsArray() @IsString({ each: true })
  fileLampiranTambahan?: string[];

  /** Label lampiran mengikuti urutan [fileLampiran, ...fileLampiranTambahan]. */
  @IsOptional() @IsArray() @IsString({ each: true })
  fileLampiranKeterangan?: string[];
}

/** Induksi ulang tambahan tanpa MCU baru (Admin HC). */
export class DaftarInduksiTambahanDto {
  @Type(() => Number)
  @IsInt()
  karyawanId: number;

  @IsDateString()
  tanggalPelaksanaan: string;

  @IsString()
  @IsNotEmpty({ message: 'Alasan induksi ulang tambahan wajib diisi' })
  @MaxLength(500)
  alasan: string;

  @IsOptional()
  @IsString()
  catatan?: string;

  @IsOptional()
  @IsString()
  fileLampiran?: string;

  @IsOptional() @IsArray() @IsString({ each: true })
  fileLampiranTambahan?: string[];
}

/** Ajukan ulang / ubah tanggal pengajuan (Admin Dept / HC). */
export class AjukanUlangInduksiDto {
  @IsDateString()
  tanggalPelaksanaan: string;

  @IsOptional()
  @IsString()
  catatan?: string;

  @IsOptional()
  @IsString()
  fileLampiran?: string;

  @IsOptional() @IsArray() @IsString({ each: true })
  fileLampiranTambahan?: string[];
}

export class TolakInduksiDto {
  @IsString()
  @IsNotEmpty({ message: 'Alasan penolakan wajib diisi' })
  @MaxLength(500)
  alasan: string;
}

export class UnggahBuktiInduksiDto {
  @IsString()
  @IsNotEmpty({ message: 'Bukti pelaksanaan induksi wajib diupload' })
  fileBukti: string;

  @IsOptional() @IsArray() @IsString({ each: true })
  fileBuktiTambahan?: string[];

  @IsOptional()
  @IsString()
  catatan?: string;
}

export class TambahBerkasInduksiDto {
  @IsArray() @ArrayMinSize(1) @IsString({ each: true })
  paths: string[];

  @IsOptional() @IsArray() @IsString({ each: true }) @MaxLength(120, { each: true })
  keterangan?: string[];
}

export class SelesaikanInduksiDto {
  @IsOptional()
  @IsString()
  catatan?: string;
}

const INDUKSI_INCLUDE = {
  karyawan: {
    select: {
      id: true,
      nik: true,
      nama: true,
      jabatan: true,
      email: true,
      akunId: true,
      statusKerja: true,
      statusKesehatanDirumahkan: true,
      tanggalMcuExpired: true,
      tanggalMcuBerikutnya: true,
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
  rekomendasiPemic: {
    select: {
      id: true,
      status: true,
      tanggalSubmit: true,
      siklusKe: true,
      fileCof: true,
      fileSuk: true,
      fileCofTambahan: true,
      fileSukTambahan: true,
      hasilMcu: {
        select: { jadwalMcu: { select: { id: true, tanggalMcu: true } } },
      },
    },
  },
  she: { select: { id: true, name: true } },
} satisfies Prisma.InduksiUlangInclude;

type InduksiLengkap = Prisma.InduksiUlangGetPayload<{ include: typeof INDUKSI_INCLUDE }>;

/** Status yang masih boleh diajukan ulang / diubah tanggalnya oleh Admin Dept. */
const BOLEH_AJUKAN_ULANG: StatusInduksiUlang[] = [
  StatusInduksiUlang.MENUNGGU,
  StatusInduksiUlang.DIAJUKAN,
  StatusInduksiUlang.DITOLAK,
  StatusInduksiUlang.TERJADWAL,
];

/** Status pengajuan jadwal yang menunggu keputusan SHE. */
const MENUNGGU_KEPUTUSAN_JADWAL: StatusInduksiUlang[] = [
  StatusInduksiUlang.MENUNGGU,
  StatusInduksiUlang.DIAJUKAN,
];

@Injectable()
export class McuInduksiService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly akses: McuAksesService,
    private readonly karyawanService: McuKaryawanService,
    private readonly notifikasi: McuNotifikasiService,
    @Optional() private readonly berkas?: McuFileService,
    @Optional() private readonly logAkses?: McuLogAksesService,
  ) {}

  /**
   * Batas lihat data induksi: HC/SHE/Dokter semua, Admin Dept hanya
   * departemennya, akun lain (Karyawan) hanya miliknya sendiri.
   */
  private async lingkupLihat(aktor: AktorMcu) {
    const petugasBerkas = await this.akses.bolehUnggahBerkasInduksi(aktor);
    const pemutusInduksi = await this.akses.bolehMemutusInduksi(aktor);
    const departemenId = petugasBerkas
      ? this.akses.saringDepartemen((await this.akses.departemenDariAkun(aktor)).map((item) => item.id))
      : pemutusInduksi
        ? undefined
        : this.akses.saringDepartemen(await this.akses.departemenLingkup(aktor));
    const petugas = petugasBerkas || this.akses.punyaPeran(
      aktor,
      UserRole.HC,
      UserRole.SHE,
      UserRole.DOKTER,
      UserRole.ADMIN_DEPT,
    ) || pemutusInduksi;
    const karyawanSendiri = petugas
      ? undefined
      : ((await this.akses.karyawanDariAkun(aktor))?.id ?? -1);
    return { departemenId, karyawanSendiri };
  }

  async daftar(filter: { status?: StatusInduksiUlang; karyawanId?: number }, aktor: AktorMcu) {
    const { departemenId, karyawanSendiri } = await this.lingkupLihat(aktor);
    const karyawanId = karyawanSendiri ?? filter.karyawanId;

    return this.prisma.induksiUlang.findMany({
      where: {
        ...(filter.status ? { status: filter.status } : {}),
        ...(karyawanId ? { karyawanId } : {}),
        ...(departemenId !== undefined ? { departemenId } : {}),
      },
      include: INDUKSI_INCLUDE,
      orderBy: [{ status: 'asc' }, { tanggalDaftar: 'desc' }],
    });
  }

  /** Pengajuan re-induksi milik sendiri, termasuk akun Admin Dept/PIC tertaut karyawan. */
  async daftarSaya(aktor: AktorMcu) {
    const karyawan = await this.akses.karyawanDariAkun(aktor);
    if (!karyawan) throw new NotFoundException('Akun ini belum tertaut ke data karyawan manapun');
    return this.prisma.induksiUlang.findMany({
      where: { karyawanId: karyawan.id },
      include: INDUKSI_INCLUDE,
      orderBy: [{ status: 'asc' }, { tanggalDaftar: 'desc' }],
    });
  }

  async detail(id: number) {
    const induksi = await this.prisma.induksiUlang.findUnique({
      where: { id },
      include: INDUKSI_INCLUDE,
    });

    if (!induksi) {
      throw new NotFoundException('Data induksi ulang tidak ditemukan');
    }

    return induksi;
  }

  /** Detail untuk tampilan: dibatasi lingkup akun (lihat lingkupLihat). */
  async detailUntuk(id: number, aktor: AktorMcu) {
    const induksi = await this.detail(id);
    const { departemenId, karyawanSendiri } = await this.lingkupLihat(aktor);
    const diLuar =
      (karyawanSendiri !== undefined && induksi.karyawanId !== karyawanSendiri) ||
      (typeof departemenId === 'object' && !departemenId.in.includes(induksi.departemenId));

    if (diLuar) {
      throw new NotFoundException('Data induksi ulang tidak ditemukan');
    }

    return induksi;
  }

  /** Rekomendasi FIT yang belum didaftarkan induksi ulangnya. */
  async menungguPendaftaran(aktor: AktorMcu) {
    // Admin OPD/Plant menerima berkas setelah Admin Dept mendaftarkan induksi;
    // mereka tidak mengajukan jadwal sendiri, jadi tidak perlu daftar FIT ini.
    if (await this.akses.bolehUnggahBerkasInduksi(aktor)) return [];
    this.akses.wajibPeran(aktor, UserRole.HC, UserRole.SHE, UserRole.ADMIN_DEPT);
    const lingkup = this.akses.saringDepartemen(await this.akses.departemenLingkup(aktor));

    return this.prisma.rekomendasiMcu.findMany({
      where: {
        status: StatusRekomendasi.FIT,
        induksiUlang: null,
        ...(lingkup !== undefined ? { hasilMcu: { jadwalMcu: { departemenId: lingkup } } } : {}),
      },
      include: {
        hasilMcu: {
          select: {
            jadwalMcu: {
              select: {
                id: true,
                tanggalMcu: true,
                karyawan: { select: { id: true, nik: true, nama: true, jabatan: true } },
                departemen: { select: { id: true, namaDepartemen: true } },
              },
            },
          },
        },
      },
      orderBy: { tanggalSubmit: 'desc' },
    });
  }

  async tambahLampiran(id: number, paths: string[], keterangan: string[] | undefined, aktor: AktorMcu, unggahPribadi = false) {
    const unggahSendiri = this.akses.punyaPeran(aktor, UserRole.KARYAWAN) || unggahPribadi;
    let induksi: InduksiLengkap;
    if (unggahSendiri) {
      if (!this.akses.punyaPeran(aktor, UserRole.KARYAWAN) && !this.akses.punyaPeran(aktor, UserRole.ADMIN_DEPT)) {
        throw new ForbiddenException('Akun ini tidak dapat mengunggah lampiran pribadi');
      }
      const karyawan = await this.akses.karyawanDariAkun(aktor);
      if (!karyawan) throw new ForbiddenException('Akun belum tertaut ke data karyawan');
      induksi = await this.detail(id);
      if (induksi.karyawanId !== karyawan.id) {
        throw new ForbiddenException('Anda hanya dapat melengkapi berkas re-induksi milik sendiri');
      }
      if (!/\bOPERATOR\b/i.test(induksi.karyawan.jabatan ?? '')) {
        throw new ForbiddenException('Upload SIM/JMO melalui re-induksi hanya untuk karyawan Operator');
      }
      if (induksi.status === StatusInduksiUlang.SELESAI) {
        throw new BadRequestException('Lampiran re-induksi yang sudah selesai tidak dapat diubah');
      }
    } else {
      await this.akses.wajibBolehUnggahBerkasInduksi(aktor);
      induksi = await this.detail(id);
      await this.akses.wajibDepartemenSendiri(aktor, induksi.departemenId);
    }
    if (!paths.length || (keterangan?.length ?? 0) > paths.length || (keterangan ?? []).some((item) => item.trim().length > 120)) {
      throw new BadRequestException('Keterangan lampiran maksimal 120 karakter dan tidak boleh melebihi jumlah berkas');
    }
    if (paths.some((path) => !path.startsWith('mcu/induksi-ulang/'))) {
      throw new BadRequestException('Pilih minimal satu berkas induksi yang valid');
    }
    const keteranganLama = [...(induksi.fileLampiranKeterangan ?? [])];
    const jumlahLama = (induksi.fileLampiran ? 1 : 0) + (induksi.fileLampiranTambahan ?? []).length;
    // Data lama menyimpan label untuk file tambahan saja. Normalisasikan agar
    // label selalu sejajar dengan [file utama, ...file tambahan].
    if (induksi.fileLampiran && keteranganLama.length !== jumlahLama) keteranganLama.unshift('');
    while (keteranganLama.length < jumlahLama) keteranganLama.push('');
    return this.prisma.induksiUlang.update({
      where: { id },
      data: {
        fileLampiranTambahan: { push: paths },
        fileLampiranKeterangan: [...keteranganLama, ...paths.map((_, index) => (keterangan?.[index] ?? '').trim())],
      },
      include: INDUKSI_INCLUDE,
    });
  }

  /** Karyawan Operator melampirkan foto SIM/JMO ke record re-induksi miliknya. */
  async unggahBerkasOperator(id: number, jenis: string, file: Express.Multer.File, aktor: AktorMcu) {
    const karyawan = await this.akses.karyawanDariAkun(aktor);
    const bisaAksesPribadi = this.akses.punyaPeran(aktor, UserRole.KARYAWAN) ||
      (this.akses.punyaPeran(aktor, UserRole.ADMIN_DEPT) && Boolean(karyawan));
    if (!bisaAksesPribadi || !karyawan) {
      throw new ForbiddenException('Akun belum tertaut ke data karyawan untuk melengkapi berkas pribadi');
    }
    const tipe = jenis.trim().toUpperCase();
    if (tipe !== 'SIM' && tipe !== 'JMO') {
      throw new BadRequestException('Jenis lampiran hanya SIM atau JMO');
    }
    const induksi = await this.detailUntuk(id, aktor);
    if (induksi.karyawanId !== karyawan.id) {
      throw new ForbiddenException('Anda hanya dapat mengunggah SIM/JMO untuk re-induksi milik sendiri');
    }
    if (!/\bOPERATOR\b/i.test(induksi.karyawan.jabatan ?? '')) {
      throw new ForbiddenException('Upload SIM/JMO melalui re-induksi hanya untuk karyawan Operator');
    }
    if (induksi.status === StatusInduksiUlang.SELESAI) {
      throw new BadRequestException('Lampiran re-induksi yang sudah selesai tidak dapat diubah');
    }
    const ekstensi = extname(file?.originalname ?? '').toLowerCase();
    const fotoHeif = ['.heic', '.heif', '.avif'].includes(ekstensi);
    if (!file?.buffer?.length || (ekstensi === '.pdf' || (!file.mimetype?.startsWith('image/') && !fotoHeif))) {
      throw new BadRequestException(`${tipe} harus berupa file foto, bukan PDF`);
    }
    if (!this.berkas) throw new BadRequestException('Layanan penyimpanan berkas MCU belum tersedia');
    const path = this.berkas.simpan(file, 'induksi-ulang');
    try {
      return await this.tambahLampiran(id, [path], [tipe], aktor, true);
    } catch (error) {
      this.berkas.hapus(path);
      throw error;
    }
  }

  /** H-9 sebelum MCU expired: ingatkan PIC Admin Dept untuk mengajukan induksi. */
  async ingatkanPengajuanInduksiH9() {
    const target = tambahHari(hariIni(), 9);
    const rekomendasi = await this.prisma.rekomendasiMcu.findMany({
      where: {
        status: StatusRekomendasi.FIT,
        induksiUlang: null,
        hasilMcu: { jadwalMcu: { karyawan: { tanggalMcuExpired: target } } },
      },
      include: {
        hasilMcu: {
          select: {
            jadwalMcu: {
              select: {
                karyawan: { select: { id: true, nama: true, nik: true, tanggalMcuExpired: true } },
                departemen: { select: { namaDepartemen: true } },
              },
            },
          },
        },
      },
    });
    let terkirim = 0;
    for (const item of rekomendasi) {
      const hariIniMulai = new Date();
      hariIniMulai.setHours(0, 0, 0, 0);
      const sudah = await this.prisma.logNotifikasiMcu.findFirst({
        where: { refTabel: 'rekomendasi_mcu', refId: item.id, tipe: TipeNotifikasiMcu.INDUKSI_ULANG, createdAt: { gte: hariIniMulai } },
        select: { id: true },
      });
      if (sudah) continue;
      const { karyawan, departemen } = item.hasilMcu.jadwalMcu;
      const pesan = `MCU ${karyawan.nama} (NIK ${karyawan.nik}) akan expired dalam 9 hari. Mohon segera ajukan induksi ulang.`;
      const targetsAdmin = await this.notifikasi.penerimaAdminDept(departemen.namaDepartemen);
      const targets = targetsAdmin;
      await this.notifikasi.kirimBanyak(targets.flatMap((targetAdmin) => this.notifikasi.duaKanal({
        tipe: TipeNotifikasiMcu.INDUKSI_ULANG,
        refTabel: 'rekomendasi_mcu', refId: item.id,
        judul: `Pengingat induksi H-9: ${karyawan.nama}`, pesan,
        waKeAkun: true, ...targetAdmin,
      })));
      terkirim += targets.length;
    }
    return { rekomendasi: rekomendasi.length, terkirim };
  }

  // ==================================================
  // NOTIFIKASI
  // ==================================================

  private isi(induksi: { id: number }, judul: string, pesan: string) {
    return {
      tipe: TipeNotifikasiMcu.INDUKSI_ULANG,
      refTabel: 'induksi_ulang',
      refId: induksi.id,
      judul,
      pesan,
    };
  }

  /** SHE menerima in-app; WA diaktifkan khusus saat jadwal re-induksi diajukan. */
  private async kabariShe(induksi: { id: number }, judul: string, pesan: string, waAktif = false) {
    await this.notifikasi.kirimBanyak(
      await this.notifikasi.untukPeran(UserRole.SHE, {
        ...this.isi(induksi, judul, pesan),
        waKeAkun: true,
        waAktif,
      }),
    );
  }

  /** Beri tahu Admin OPD/Plant untuk melengkapi berkas sertifikat operator. */
  private async kabariPetugasSertifikat(induksi: InduksiLengkap) {
    if (!/\bOPERATOR\b/i.test(induksi.karyawan.jabatan ?? '')) return;
    const targets = await this.notifikasi.penerimaPetugasSertifikat(induksi.departemen.namaDepartemen);
    await this.notifikasi.kirimBanyak(
      targets.flatMap((target) =>
        this.notifikasi.duaKanal({
          ...this.isi(
            induksi,
            `Berkas sertifikat re-induksi: ${induksi.karyawan.nama}`,
            `Jadwal re-induksi K3 ${this.identitas(induksi)} sudah diajukan. ` +
              'Mohon lengkapi berkas sertifikat pada data induksi ulang.',
          ),
          ...target,
          waKeAkun: true,
          waAktif: true,
        }),
      ),
    );
  }

  /** Admin Dept departemen terkait menerima notifikasi in-app. */
  private async kabariAdminDept(
    induksi: InduksiLengkap,
    judul: string,
    pesan: string,
    tambahan: TargetNotifikasi[] = [],
  ) {
    const target = [
      ...(await this.notifikasi.penerimaAdminDept(induksi.departemen.namaDepartemen)),
      ...tambahan,
    ].filter((item) => item.penerimaId);

    await this.notifikasi.kirimBanyak(
      target.flatMap((item) =>
        this.notifikasi.duaKanal({ ...this.isi(induksi, judul, pesan), waKeAkun: true, ...item }),
      ),
    );
  }

  private identitas(induksi: InduksiLengkap) {
    return `${induksi.karyawan.nama} (NIK ${induksi.karyawan.nik}, ${induksi.departemen.namaDepartemen})`;
  }

  private tanggalValid(nilai: string | undefined) {
    if (!nilai) {
      throw new BadRequestException('Tanggal pelaksanaan induksi ulang wajib diisi');
    }
    const tanggal = tanggalSaja(nilai);
    if (tanggal.getTime() < hariIni().getTime()) {
      throw new BadRequestException('Tanggal pelaksanaan induksi ulang tidak boleh sebelum hari ini');
    }
    const selisihHari = Math.round((tanggal.getTime() - hariIni().getTime()) / 86_400_000);
    if (selisihHari < 7) {
      throw new BadRequestException('Jadwal induksi ulang harus didaftarkan minimal H-7');
    }
    if (![0, 2, 4].includes(tanggal.getUTCDay())) {
      throw new BadRequestException('Induksi ulang hanya dapat dijadwalkan hari Selasa, Kamis, atau Minggu');
    }
    return tanggal;
  }

  private async wajibJadwalkan(aktor: AktorMcu) {
    await this.akses.wajibJadwalkanInduksi(aktor);
  }

  private async wajibUnggah(aktor: AktorMcu) {
    await this.akses.wajibUnggahBuktiInduksi(aktor);
  }

  /** SHE/HC pemutus: SHE tidak boleh memutus induksinya sendiri. */
  private async wajibPemutus(aktor: AktorMcu, induksi: { karyawanId: number }) {
    await this.akses.wajibBolehMemutusInduksi(aktor);
    if (!this.akses.punyaPeran(aktor, UserRole.HC)) {
      await this.akses.wajibBukanMilikSendiri(aktor, induksi.karyawanId, 'petugas SHE lain');
    }
  }

  // ==================================================
  // PENGAJUAN (Admin Dept / HC)
  // ==================================================

  /** Admin Dept mengajukan jadwal induksi ulang; menunggu persetujuan SHE. */
  async daftarkan(
    rekomendasiId: number,
    dto: DaftarInduksiDto,
    aktor: AktorMcu,
  ) {
    await this.wajibJadwalkan(aktor);

    const rekomendasi = await this.prisma.rekomendasiMcu.findUnique({
      where: { id: rekomendasiId },
      include: {
        induksiUlang: true,
        hasilMcu: {
          include: {
            jadwalMcu: { include: { karyawan: true, departemen: true } },
          },
        },
      },
    });

    if (!rekomendasi) {
      throw new NotFoundException('Rekomendasi tidak ditemukan');
    }

    if (rekomendasi.status !== StatusRekomendasi.FIT) {
      throw new BadRequestException(
        'Induksi ulang hanya untuk rekomendasi berstatus FIT',
      );
    }

    if (rekomendasi.induksiUlang) {
      throw new BadRequestException(
        'Induksi ulang untuk rekomendasi ini sudah didaftarkan',
      );
    }

    const jadwal = rekomendasi.hasilMcu.jadwalMcu;

    await this.akses.wajibDepartemenSendiri(aktor, jadwal.departemenId);

    const tanggalPelaksanaan = this.tanggalValid(dto.tanggalPelaksanaan);

    // SIM/JMO yang pernah diunggah karyawan sebelum pengajuan tetap dipakai
    // pada record re-induksi ini agar karyawan/Admin tidak perlu upload ulang.
    const dokumenKaryawan = await this.prisma.mcuDokumenKaryawan.findMany({
      where: { karyawanId: jadwal.karyawanId, jenis: { in: ['SIM', 'JMO'] } },
      select: { path: true, jenis: true },
      orderBy: { createdAt: 'asc' },
    });
    const lampiranPengajuan = [dto.fileLampiran, ...(dto.fileLampiranTambahan ?? [])]
      .filter((path): path is string => Boolean(path));
    const keteranganPengajuan = dto.fileLampiranKeterangan ?? [];
    const pathSudahAda = new Set(lampiranPengajuan);
    const dokumenTambahan = dokumenKaryawan.filter((dokumen) => !pathSudahAda.has(dokumen.path));
    const semuaLampiran = [...lampiranPengajuan, ...dokumenTambahan.map((dokumen) => dokumen.path)];
    const semuaKeterangan = [
      ...lampiranPengajuan.map((_, index) => keteranganPengajuan[index] ?? ''),
      ...dokumenTambahan.map((dokumen) => dokumen.jenis),
    ];

    const induksi = await this.prisma.induksiUlang.create({
      data: {
        karyawanId: jadwal.karyawanId,
        rekomendasiPemicId: rekomendasi.id,
        departemenId: jadwal.departemenId,
        status: StatusInduksiUlang.DIAJUKAN,
        tanggalPelaksanaan,
        catatan: dto.catatan?.trim() || null,
        fileLampiran: semuaLampiran[0] ?? null,
        fileLampiranTambahan: semuaLampiran.slice(1),
        fileLampiranKeterangan: semuaKeterangan,
      },
      include: INDUKSI_INCLUDE,
    });

    await this.kabariShe(
      induksi,
      `Pengajuan induksi ulang: ${induksi.karyawan.nama}`,
      `${this.identitas(induksi)} telah dinyatakan FIT. Admin Dept mengajukan ` +
        `induksi ulang K3 pada ${formatTanggalIndonesia(tanggalPelaksanaan)} pukul 13.30 WITA. ` +
        'Mohon setujui atau tolak jadwalnya di menu Induksi Ulang.',
      true,
    );
    await this.kabariPetugasSertifikat(induksi);

    return induksi;
  }

  /**
   * Induksi ulang tambahan: tanpa MCU baru / rekomendasi FIT (mis. setelah
   * MCU Khusus, kembali dari cuti panjang, pindah area kerja). Hanya Admin HC
   * & Admin Utama. Mengikuti alur persetujuan SHE yang sama; saat selesai
   * TIDAK mengubah masa berlaku MCU.
   */
  async daftarkanTambahan(dto: DaftarInduksiTambahanDto, aktor: AktorMcu) {
    this.akses.wajibPeran(aktor, UserRole.HC);

    const karyawan = await this.prisma.karyawan.findUnique({
      where: { id: dto.karyawanId },
      include: { departemen: true },
    });
    if (!karyawan) {
      throw new NotFoundException('Karyawan tidak ditemukan');
    }
    if (karyawan.statusKerja === StatusKerja.RESIGN) {
      throw new BadRequestException('Karyawan berstatus resign tidak dapat didaftarkan induksi ulang');
    }

    const alasan = dto.alasan?.trim();
    if (!alasan) {
      throw new BadRequestException('Alasan induksi ulang tambahan wajib diisi');
    }
    const tanggalPelaksanaan = this.tanggalValid(dto.tanggalPelaksanaan);

    const berjalan = await this.prisma.induksiUlang.findFirst({
      where: { karyawanId: karyawan.id, status: { not: StatusInduksiUlang.SELESAI } },
      select: { id: true },
    });
    if (berjalan) {
      throw new BadRequestException(
        `${karyawan.nama} masih memiliki induksi ulang yang belum selesai`,
      );
    }

    const induksi = await this.prisma.induksiUlang.create({
      data: {
        karyawanId: karyawan.id,
        departemenId: karyawan.departemenId,
        tambahan: true,
        alasanTambahan: alasan,
        status: StatusInduksiUlang.DIAJUKAN,
        tanggalPelaksanaan,
        catatan: dto.catatan?.trim() || null,
        fileLampiran: dto.fileLampiran || null,
        fileLampiranTambahan: dto.fileLampiranTambahan ?? [],
      },
      include: INDUKSI_INCLUDE,
    });

    await this.kabariShe(
      induksi,
      `Pengajuan induksi ulang tambahan: ${karyawan.nama}`,
      `${this.identitas(induksi)} diajukan induksi ulang K3 tambahan pada ` +
        `${formatTanggalIndonesia(tanggalPelaksanaan)}. Alasan: ${alasan}. ` +
        'Mohon setujui atau tolak jadwalnya di menu Induksi Ulang.',
      true,
    );
    await this.kabariPetugasSertifikat(induksi);

    return induksi;
  }

  /**
   * Admin Dept/HC mengajukan ulang tanggal (setelah ditolak SHE, atau ingin
   * mengubah tanggal yang sudah disetujui). Status kembali DIAJUKAN.
   */
  async ajukanUlang(id: number, dto: AjukanUlangInduksiDto, aktor: AktorMcu) {
    await this.wajibJadwalkan(aktor);
    const induksi = await this.detail(id);
    await this.akses.wajibDepartemenSendiri(aktor, induksi.departemenId);

    if (!BOLEH_AJUKAN_ULANG.includes(induksi.status)) {
      throw new BadRequestException(
        induksi.status === StatusInduksiUlang.SELESAI
          ? 'Induksi ulang sudah selesai'
          : 'Bukti pelaksanaan sedang diverifikasi SHE, jadwal tidak dapat diubah',
      );
    }

    const tanggalPelaksanaan = this.tanggalValid(dto.tanggalPelaksanaan);
    const lampiranBaru = dto.fileLampiran || null;

    const diperbarui = await this.prisma.induksiUlang.update({
      where: { id },
      data: {
        status: StatusInduksiUlang.DIAJUKAN,
        tanggalPelaksanaan,
        alasanTolak: null,
        jadwalDisetujuiAt: null,
        ...(lampiranBaru ? { fileLampiran: lampiranBaru } : {}),
        ...(dto.fileLampiranTambahan?.length ? { fileLampiranTambahan: { push: dto.fileLampiranTambahan } } : {}),
        ...(dto.catatan !== undefined ? { catatan: dto.catatan?.trim() || null } : {}),
      },
      include: INDUKSI_INCLUDE,
    });

    if (lampiranBaru && induksi.fileLampiran && induksi.fileLampiran !== lampiranBaru) {
      this.berkas?.hapus(induksi.fileLampiran);
    }

    await this.kabariShe(
      diperbarui,
      `Pengajuan ulang induksi ulang: ${diperbarui.karyawan.nama}`,
      `${this.identitas(diperbarui)} diajukan ulang induksi ulang K3 pada ` +
        `${formatTanggalIndonesia(tanggalPelaksanaan)} pukul 13.30 WITA. ` +
        'Mohon setujui atau tolak jadwalnya di menu Induksi Ulang.',
      true,
    );
    await this.kabariPetugasSertifikat(diperbarui);

    return diperbarui;
  }

  // ==================================================
  // KEPUTUSAN JADWAL (SHE)
  // ==================================================

  /** SHE menyetujui jadwal yang diajukan -> TERJADWAL. */
  async setujuiJadwal(id: number, aktor: AktorMcu) {
    const induksi = await this.detail(id);
    await this.wajibPemutus(aktor, induksi);

    if (!MENUNGGU_KEPUTUSAN_JADWAL.includes(induksi.status)) {
      throw new BadRequestException('Induksi ulang ini tidak sedang menunggu persetujuan jadwal');
    }
    if (!induksi.tanggalPelaksanaan) {
      throw new BadRequestException('Tanggal pelaksanaan belum diajukan');
    }

    const diperbarui = await this.prisma.induksiUlang.update({
      where: { id },
      data: {
        status: StatusInduksiUlang.TERJADWAL,
        sheId: aktor.id,
        jadwalDisetujuiAt: new Date(),
        alasanTolak: null,
      },
      include: INDUKSI_INCLUDE,
    });

    const tanggalTeks = formatTanggalIndonesia(diperbarui.tanggalPelaksanaan);

    await this.kabariAdminDept(
      diperbarui,
      `Jadwal induksi ulang disetujui: ${diperbarui.karyawan.nama}`,
      `Jadwal induksi ulang K3 ${this.identitas(diperbarui)} pada ${tanggalTeks} pukul 13.30 WITA ` +
        'DISETUJUI SHE. Setelah dilaksanakan, upload bukti pelaksanaan di menu Induksi Ulang.',
    );

    if (diperbarui.karyawan.akunId) {
      await this.notifikasi.kirimBanyak(
        this.notifikasi.duaKanal({
          ...this.isi(diperbarui, 'Jadwal induksi ulang K3', `Induksi ulang K3 dijadwalkan pada ${tanggalTeks} pukul 13.30 WITA.`),
          penerimaId: diperbarui.karyawan.akunId,
          penerimaEmail: diperbarui.karyawan.email,
          waAktif: true,
        }),
      );
    }

    return diperbarui;
  }

  /** SHE menolak jadwal yang diajukan -> DITOLAK; Admin Dept mengajukan ulang. */
  async tolakJadwal(id: number, dto: TolakInduksiDto, aktor: AktorMcu) {
    const induksi = await this.detail(id);
    await this.wajibPemutus(aktor, induksi);

    if (!MENUNGGU_KEPUTUSAN_JADWAL.includes(induksi.status)) {
      throw new BadRequestException('Induksi ulang ini tidak sedang menunggu persetujuan jadwal');
    }
    const alasan = dto.alasan?.trim();
    if (!alasan) {
      throw new BadRequestException('Alasan penolakan wajib diisi');
    }

    const diperbarui = await this.prisma.induksiUlang.update({
      where: { id },
      data: { status: StatusInduksiUlang.DITOLAK, sheId: aktor.id, alasanTolak: alasan },
      include: INDUKSI_INCLUDE,
    });

    await this.kabariAdminDept(
      diperbarui,
      `Jadwal induksi ulang DITOLAK: ${diperbarui.karyawan.nama}`,
      `Pengajuan induksi ulang K3 ${this.identitas(diperbarui)} pada ` +
        `${formatTanggalIndonesia(diperbarui.tanggalPelaksanaan)} ditolak SHE. ` +
        `Alasan: ${alasan}. Silakan ajukan ulang tanggal di menu Induksi Ulang.`,
    );

    return diperbarui;
  }

  // ==================================================
  // BUKTI PELAKSANAAN
  // ==================================================

  /** Admin Dept/HC upload bukti pelaksanaan -> menunggu verifikasi SHE. */
  async unggahBukti(id: number, dto: UnggahBuktiInduksiDto, aktor: AktorMcu) {
    await this.wajibUnggah(aktor);
    const induksi = await this.detail(id);
    await this.akses.wajibDepartemenSendiri(aktor, induksi.departemenId);

    if (induksi.status !== StatusInduksiUlang.TERJADWAL) {
      throw new BadRequestException(
        'Bukti hanya dapat diupload untuk induksi ulang yang jadwalnya sudah disetujui SHE',
      );
    }
    if (induksi.tanggalPelaksanaan && induksi.tanggalPelaksanaan.getTime() > hariIni().getTime()) {
      throw new BadRequestException(
        `Induksi ulang baru dilaksanakan ${formatTanggalIndonesia(induksi.tanggalPelaksanaan)}. Upload bukti setelah pelaksanaan.`,
      );
    }
    if (!dto.fileBukti) {
      throw new BadRequestException('Bukti pelaksanaan induksi wajib diupload');
    }

    const diperbarui = await this.prisma.induksiUlang.update({
      where: { id },
      data: {
        status: StatusInduksiUlang.MENUNGGU_VERIFIKASI,
        ...(induksi.fileBukti ? { fileBuktiTambahan: { push: [dto.fileBukti, ...(dto.fileBuktiTambahan ?? [])] } } : { fileBukti: dto.fileBukti, fileBuktiTambahan: dto.fileBuktiTambahan ?? [] }),
        buktiDiunggahAt: new Date(),
        alasanTolak: null,
        ...(dto.catatan !== undefined ? { catatan: dto.catatan?.trim() || null } : {}),
      },
      include: INDUKSI_INCLUDE,
    });

    await this.kabariShe(
      diperbarui,
      `Bukti induksi ulang masuk: ${diperbarui.karyawan.nama}`,
      `Admin Dept telah mengupload bukti pelaksanaan induksi ulang K3 ${this.identitas(diperbarui)}. ` +
        'Mohon verifikasi (setujui/tolak) di menu Induksi Ulang.',
    );

    return diperbarui;
  }

  /** SHE menolak bukti -> kembali TERJADWAL; Admin Dept upload ulang. */
  async tolakBukti(id: number, dto: TolakInduksiDto, aktor: AktorMcu) {
    const induksi = await this.detail(id);
    await this.wajibPemutus(aktor, induksi);

    if (induksi.status !== StatusInduksiUlang.MENUNGGU_VERIFIKASI) {
      throw new BadRequestException('Induksi ulang ini tidak sedang menunggu verifikasi bukti');
    }
    const alasan = dto.alasan?.trim();
    if (!alasan) {
      throw new BadRequestException('Alasan penolakan wajib diisi');
    }

    const diperbarui = await this.prisma.induksiUlang.update({
      where: { id },
      data: { status: StatusInduksiUlang.TERJADWAL, sheId: aktor.id, alasanTolak: alasan },
      include: INDUKSI_INCLUDE,
    });

    await this.kabariAdminDept(
      diperbarui,
      `Bukti induksi ulang DITOLAK: ${diperbarui.karyawan.nama}`,
      `Bukti pelaksanaan induksi ulang K3 ${this.identitas(diperbarui)} ditolak SHE. ` +
        `Alasan: ${alasan}. Silakan upload ulang bukti di menu Induksi Ulang.`,
    );

    return diperbarui;
  }

  /**
   * Hapus pendaftaran induksi yang salah (belum selesai). Rekomendasi FIT
   * pemicunya bisa didaftarkan ulang.
   */
  async hapus(id: number, aktor: AktorMcu) {
    this.akses.wajibPeran(aktor, UserRole.ADMIN_DEPT, UserRole.HC, UserRole.SHE);
    if (this.akses.punyaPeran(aktor, UserRole.ADMIN_DEPT) && !(await this.akses.bolehJadwalkanInduksi(aktor))) {
      await this.akses.wajibJadwalkanInduksi(aktor);
    }
    const induksi = await this.detail(id);

    if (induksi.status === StatusInduksiUlang.SELESAI) {
      throw new BadRequestException(
        'Induksi ulang sudah selesai dan masa berlaku MCU sudah diperbarui, tidak dapat dihapus',
      );
    }
    if (!this.akses.punyaPeran(aktor, UserRole.HC) && !this.akses.punyaPeran(aktor, UserRole.SHE)) {
      await this.akses.wajibDepartemenSendiri(aktor, induksi.departemenId);
    }
    if (!this.akses.punyaPeran(aktor, UserRole.HC, UserRole.ADMIN_DEPT)) {
      await this.akses.wajibBukanMilikSendiri(aktor, induksi.karyawanId, 'petugas SHE lain');
    }

    await this.prisma.induksiUlang.delete({ where: { id } });
    this.berkas?.hapusBanyak([induksi.fileLampiran, induksi.fileBukti, ...induksi.fileLampiranTambahan, ...induksi.fileBuktiTambahan]);
    return { message: 'Pendaftaran induksi ulang berhasil dihapus' };
  }

  /** Buka lampiran pengajuan / bukti pelaksanaan (petugas sesuai lingkup). */
  async pathBerkas(id: number, jenis: string, aktor: AktorMcu) {
    if (!this.akses.punyaPeran(aktor, UserRole.HC, UserRole.SHE, UserRole.ADMIN_DEPT, UserRole.KARYAWAN)) {
      await this.akses.wajibBolehUnggahBerkasInduksi(aktor);
    }
    const tambahan = /^(lampiran|bukti)-(\d+)$/.exec(jenis);
    if (jenis !== 'lampiran' && jenis !== 'bukti' && !tambahan) {
      throw new NotFoundException('Jenis berkas tidak dikenal');
    }
    const induksi = await this.detailUntuk(id, aktor);
    const path = tambahan
      ? (tambahan[1] === 'lampiran'
          ? [induksi.fileLampiran, ...induksi.fileLampiranTambahan]
          : [induksi.fileBukti, ...induksi.fileBuktiTambahan])[Number(tambahan[2]) - 1]
      : jenis === 'lampiran' ? induksi.fileLampiran : induksi.fileBukti;
    if (!path || !this.berkas) {
      throw new NotFoundException(
        jenis === 'lampiran' ? 'Pengajuan ini tidak memiliki lampiran' : 'Bukti pelaksanaan belum diupload',
      );
    }

    await this.logAkses?.catat(
      aktor,
      jenis.startsWith('lampiran') ? 'INDUKSI_LAMPIRAN' : 'INDUKSI_BUKTI',
      id,
      induksi.karyawan,
    );

    return this.berkas.resolveAbsolut(path);
  }

  /**
   * SHE menyetujui bukti pelaksanaan -> SELESAI. Di titik ini masa berlaku
   * MCU baru ditetapkan dan pemicu siklus berikutnya (H-3 bulan) dihitung
   * ulang. Karyawan dirumahkan yang lolos FIT MCU (tahap 2) diaktifkan kembali.
   */
  async selesaikan(id: number, dto: SelesaikanInduksiDto, aktor: AktorMcu) {
    const induksi = await this.detail(id);
    await this.wajibPemutus(aktor, induksi);

    if (induksi.status === StatusInduksiUlang.SELESAI) {
      throw new BadRequestException('Induksi ulang sudah selesai');
    }
    if (induksi.status !== StatusInduksiUlang.MENUNGGU_VERIFIKASI) {
      throw new BadRequestException(
        'Induksi ulang hanya dapat diselesaikan setelah Admin Dept mengupload bukti pelaksanaan',
      );
    }

    // Induksi tambahan tidak punya MCU pemicu -> masa berlaku MCU tetap.
    const tanggalMcu = induksi.rekomendasiPemic?.hasilMcu.jadwalMcu.tanggalMcu ?? null;

    const hasilTx = await this.prisma.$transaction(async (tx) => {
      const hasil = await tx.induksiUlang.update({
        where: { id },
        data: {
          status: StatusInduksiUlang.SELESAI,
          selesaiAt: new Date(),
          sheId: aktor.id,
          alasanTolak: null,
          ...(dto.catatan !== undefined
            ? { catatan: dto.catatan?.trim() || null }
            : {}),
        },
        include: INDUKSI_INCLUDE,
      });

      if (!tanggalMcu) {
        return { ...hasil, masaBerlaku: null };
      }

      const masaBerlaku = await this.karyawanService.perbaruiMasaBerlaku(
        hasil.karyawanId,
        tanggalMcu,
        tx,
      );

      // FIT MCU lengkap mengakhiri tahap 2 karyawan dirumahkan.
      if (hasil.karyawan.statusKerja === StatusKerja.DIRUMAHKAN) {
        await tx.karyawan.update({
          where: { id: hasil.karyawanId },
          data: {
            statusKerja: StatusKerja.AKTIF,
            statusKesehatanDirumahkan: null,
          },
        });
      }

      return { ...hasil, masaBerlaku };
    });

    const { masaBerlaku, ...diperbarui } = hasilTx;
    const berlakuSampai = formatTanggalIndonesia(masaBerlaku?.tanggalMcuExpired ?? null);
    const mcuBerikutnya = formatTanggalIndonesia(masaBerlaku?.tanggalMcuBerikutnya ?? null);

    const pesan = diperbarui.tambahan
      ? 'Induksi ulang K3 tambahan telah dilaksanakan dan diverifikasi SHE. Masa berlaku MCU tidak berubah.'
      : 'Induksi ulang K3 telah dilaksanakan dan diverifikasi SHE. MCU berlaku sampai ' +
        `${berlakuSampai}; MCU periodik berikutnya mulai dijadwalkan ` +
        `${mcuBerikutnya} (pengingat otomatis dikirim pada tanggal tersebut).`;
    const judul = `Induksi ulang selesai: ${diperbarui.karyawan.nama}`;

    // Admin Dept: in-app + WA ke nomor akun. Karyawan & HC: in-app (+ WA karyawan).
    await this.kabariAdminDept(diperbarui, judul, pesan);

    const lain = [
      { penerimaId: diperbarui.karyawan.akunId, penerimaEmail: diperbarui.karyawan.email },
      ...(await this.notifikasi.penerimaPeran(UserRole.HC)),
    ].filter((item) => item.penerimaId);

    await this.notifikasi.kirimBanyak(
      lain.flatMap((item) => this.notifikasi.duaKanal({ ...this.isi(diperbarui, judul, pesan), ...item })),
    );

    return diperbarui;
  }

  /**
   * Tahap 1 karyawan dirumahkan: FIT atas penyakit yang diderita.
   * Setelah ini karyawan lanjut MCU lengkap untuk tahap 2.
   */
  async tandaiFitSakit(karyawanId: number, aktor: AktorMcu) {
    this.akses.wajibPeran(aktor, UserRole.HC, UserRole.DOKTER);

    const karyawan = await this.prisma.karyawan.findUnique({
      where: { id: karyawanId },
    });

    if (!karyawan) {
      throw new NotFoundException('Karyawan tidak ditemukan');
    }

    if (karyawan.statusKerja !== StatusKerja.DIRUMAHKAN) {
      throw new BadRequestException(
        'Tahap FIT dari sakit hanya berlaku untuk karyawan dirumahkan',
      );
    }

    return this.prisma.karyawan.update({
      where: { id: karyawanId },
      data: {
        statusKesehatanDirumahkan: StatusKesehatanDirumahkan.FIT_SAKIT,
      },
    });
  }
}
