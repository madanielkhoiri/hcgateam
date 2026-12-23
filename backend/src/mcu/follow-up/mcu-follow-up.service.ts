// ==================================================
// FILE: backend/src/mcu/follow-up/mcu-follow-up.service.ts
// FUNGSI: Siklus Follow Up sampai FIT tanpa dead-end
// Referensi: Bagian 4.7 alur-workflow-mcu-periodik-v3.md
// Aturan: rentang pelaksanaan FU (dari - sampai tanggal) ditentukan
// Dokter saat rekomendasi; Admin Dept mengajukan tanggal & klinik FU
// di dalam rentang itu (klinik dikabari WA lalu upload hasil);
// HC boleh mengoreksi rentang/pembiayaan, dan bila terlewat HC
// me-reminder Admin Dept untuk penjadwalan FU ulang.
// ==================================================

import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { IsDateString, IsEnum, IsInt, IsOptional, IsString, MaxLength } from 'class-validator';
import {
  PosBiayaFollowUp,
  Prisma,
  StatusFollowUp,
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
import {
  formatTanggalIndonesia,
  hariIni,
  selisihHari,
  tambahHari,
  tambahBulan,
  tanggalSaja,
} from '../mcu-date.util';
import { McuNotifikasiService } from '../notifikasi/mcu-notifikasi.service';
import { McuLogAksesService } from '../common/mcu-log-akses.service';

// ==================================================
// DTO
// ==================================================

export class TetapkanBatasFuDto {
  /** Opsional: tanggal mulai rentang FU (default: tetap / hari ini). */
  @IsOptional()
  @IsDateString()
  tanggalMulaiFu?: string;

  @IsDateString()
  batasWaktuFu: string;

  @IsOptional()
  @IsInt()
  klinikId?: number;

  @IsEnum(PosBiayaFollowUp)
  posBiaya: PosBiayaFollowUp;
}

export class PilihTanggalFuDto {
  @IsDateString()
  tanggalPilihanKaryawan: string;

  @IsOptional()
  @IsInt()
  klinikId?: number;

  /** Klinik di luar daftar master - diketik manual (klinikId dikosongkan). */
  @IsOptional()
  @IsString()
  @MaxLength(150, { message: 'Nama klinik maksimal 150 karakter' })
  namaKlinikManual?: string;
}

export class ReminderFuDto {
  @IsOptional()
  @IsString()
  catatan?: string;

  /**
   * Batas FU baru (opsional). Tanpa ini Admin Dept tidak bisa menjadwalkan
   * ulang karena batas lama sudah lewat.
   */
  @IsOptional()
  @IsDateString()
  batasBaru?: string;
}

const FU_INCLUDE = {
  karyawan: {
    select: {
      id: true,
      nik: true,
      nama: true,
      email: true,
      noTelepon: true,
      akunId: true,
      departemenId: true,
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
  rekomendasi: {
    select: {
      id: true,
      status: true,
      siklusKe: true,
      tanggalSubmit: true,
      suratRujukanFu: true,
      nomorSuratRujukan: true,
      catatanMedisTerbatas: true,
      hasilMcu: {
        select: {
          id: true,
          jadwalMcu: { select: { id: true, tanggalMcu: true, kodeMcu: true, jenisMcu: true } },
        },
      },
    },
  },
  klinik: { select: { id: true, namaKlinik: true, terkoneksi: true, akunId: true } },
  ditetapkanOleh: { select: { id: true, name: true, role: true } },
  hasilFollowUp: {
    select: {
      id: true,
      tanggalSubmit: true,
      statusReview: true,
      tipePengunggah: true,
      namaFileAsli: true,
      diunggahOleh: {
        select: { id: true, name: true, klinikDikelola: { select: { namaKlinik: true }, take: 1 } },
      },
      rekomendasiBaru: { select: { id: true, status: true } },
    },
    orderBy: { tanggalSubmit: 'desc' },
  },
} satisfies Prisma.FollowUpInclude;

@Injectable()
export class McuFollowUpService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly akses: McuAksesService,
    private readonly berkas: McuFileService,
    private readonly notifikasi: McuNotifikasiService,
    @Optional() private readonly logAkses?: McuLogAksesService,
  ) {}

  /**
   * `halaman` opsional: kalau tidak dikirim, kembalikan array biasa (dipakai
   * untuk hitung total "terlambat" independen dari halaman yang sedang
   * ditampilkan). Kalau `halaman` dikirim, kembalikan bentuk
   * { data, total, halaman, ukuranHalaman } untuk tabel utama.
   */
  async daftar(
    filter: {
      status?: StatusFollowUp;
      karyawanId?: number;
      terlambat?: boolean;
      bulan?: number;
      tahun?: number;
      cari?: string;
      halaman?: string;
      ukuranHalaman?: string;
    },
    aktor: AktorMcu,
  ) {
    // Karyawan biasa cuma boleh lihat FU miliknya sendiri — scoping WAJIB
    // dari sisi server (bukan percaya query param karyawanId dari client).
    const karyawanIdEfektif =
      this.akses.hanyaMilikSendiri(aktor)
        ? (await this.akses.karyawanDariAkun(aktor))?.id ?? -1
        : filter.karyawanId;

    // Filter bulan/tahun dipindah ke sini (dulu di frontend, cuma memfilter
    // baris yang sudah termuat) supaya tetap benar walau daftarnya dipaginate
    // — didasarkan tanggal MCU asal (rekomendasi -> hasilMcu -> jadwalMcu).
    const tahunEfektif = filter.tahun ?? (filter.bulan ? new Date().getUTCFullYear() : undefined);
    const rentangTanggalMcu = tahunEfektif
      ? {
          gte: new Date(Date.UTC(tahunEfektif, filter.bulan ? filter.bulan - 1 : 0, 1)),
          lt: filter.bulan
            ? new Date(Date.UTC(tahunEfektif, filter.bulan, 1))
            : new Date(Date.UTC(tahunEfektif + 1, 0, 1)),
        }
      : undefined;

    // Akun Klinik hanya melihat FU yang dilaksanakan di kliniknya, atau
    // (bila klinik FU belum ditentukan) yang MCU asalnya di klinik itu.
    const klinikId = await this.akses.klinikLingkup(aktor);
    // Admin Dept hanya melihat FU dari MCU departemennya sendiri.
    const departemenId = this.akses.saringDepartemen(await this.akses.departemenLingkup(aktor));

    const where = {
      ...(klinikId !== null ? this.filterKlinik(klinikId) : {}),
      ...(departemenId !== undefined
        ? { AND: [{ rekomendasi: { hasilMcu: { jadwalMcu: { departemenId } } } }] }
        : {}),
      ...(filter.status ? { status: filter.status } : {}),
      ...(karyawanIdEfektif ? { karyawanId: karyawanIdEfektif } : {}),
      ...(filter.terlambat
        ? {
            batasWaktuFu: { not: null, lt: hariIni() },
            status: {
              notIn: [StatusFollowUp.SELESAI, StatusFollowUp.TERLAKSANA],
            },
          }
        : {}),
      ...(rentangTanggalMcu
        ? { rekomendasi: { hasilMcu: { jadwalMcu: { tanggalMcu: rentangTanggalMcu } } } }
        : {}),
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
    };

    if (filter.halaman) {
      const param = paramHalaman(filter.halaman, filter.ukuranHalaman);
      const [daftar, total] = await Promise.all([
        this.prisma.followUp.findMany({
          where,
          include: FU_INCLUDE,
          orderBy: [{ batasWaktuFu: 'asc' }, { id: 'desc' }],
          skip: param.skip,
          take: param.take,
        }),
        this.prisma.followUp.count({ where }),
      ]);

      return hasilHalaman(
        daftar.map((item) => this.lengkapiStatusBatas(item)),
        total,
        param,
      );
    }

    const daftar = await this.prisma.followUp.findMany({
      where,
      include: FU_INCLUDE,
      orderBy: [{ batasWaktuFu: 'asc' }, { id: 'desc' }],
    });

    return daftar.map((item) => this.lengkapiStatusBatas(item));
  }

  async detail(id: number, aktor: AktorMcu) {
    const followUp = await this.prisma.followUp.findUnique({
      where: { id },
      include: FU_INCLUDE,
    });

    if (!followUp) {
      throw new NotFoundException('Data Follow Up tidak ditemukan');
    }

    if (this.akses.hanyaMilikSendiri(aktor)) {
      const karyawan = await this.akses.karyawanDariAkun(aktor);

      if (!karyawan || followUp.karyawanId !== karyawan.id) {
        throw new NotFoundException('Data Follow Up tidak ditemukan');
      }
    }

    const klinikId = await this.akses.klinikLingkup(aktor);

    if (klinikId !== null) {
      const milikKlinik = await this.prisma.followUp.count({
        where: { id, ...this.filterKlinik(klinikId) },
      });

      if (!milikKlinik) {
        throw new NotFoundException('Data Follow Up tidak ditemukan');
      }
    }

    const departemenId = this.akses.saringDepartemen(await this.akses.departemenLingkup(aktor));
    if (departemenId !== undefined) {
      const milikDepartemen = await this.prisma.followUp.count({
        where: { id, rekomendasi: { hasilMcu: { jadwalMcu: { departemenId } } } },
      });

      if (!milikDepartemen) {
        throw new NotFoundException('Data Follow Up tidak ditemukan');
      }
    }

    return this.lengkapiStatusBatas(followUp);
  }

  private filterKlinik(klinikId: number): Prisma.FollowUpWhereInput {
    return {
      OR: [
        { klinikId },
        {
          klinikId: null,
          rekomendasi: { hasilMcu: { jadwalMcu: { klinikId } } },
        },
      ],
    };
  }

  /** Follow Up milik akun karyawan yang sedang login. */
  async followUpSaya(aktor: AktorMcu) {
    const karyawan = await this.akses.karyawanDariAkun(aktor);

    if (!karyawan) {
      throw new NotFoundException(
        'Akun ini belum tertaut ke data karyawan manapun',
      );
    }

    return this.daftar({ karyawanId: karyawan.id }, aktor);
  }

  /** Upload hasil FU sendiri untuk karyawan yang juga bertugas sebagai Admin Dept/PIC. */
  async unggahHasilSaya(id: number, file: Express.Multer.File, aktor: AktorMcu) {
    const karyawan = await this.akses.karyawanDariAkun(aktor);
    if (!karyawan) throw new NotFoundException('Akun ini belum tertaut ke data karyawan manapun');
    const followUp = await this.detail(id, aktor);
    if (followUp.karyawanId !== karyawan.id) {
      throw new ForbiddenException('Anda hanya dapat mengunggah hasil Follow Up milik sendiri');
    }
    return this.unggahHasil(id, file, aktor);
  }

  /**
   * HC mengoreksi rentang FU dari Dokter dan menetapkan pembiayaan / klinik
   * rujukan. Rentang utama tetap ditentukan Dokter saat rekomendasi.
   */
  async tetapkanBatas(id: number, dto: TetapkanBatasFuDto, aktor: AktorMcu) {
    this.akses.wajibPeran(aktor, UserRole.HC);

    const followUp = await this.detail(id, aktor);
    const batas = tanggalSaja(dto.batasWaktuFu);
    const mulai = dto.tanggalMulaiFu ? tanggalSaja(dto.tanggalMulaiFu) : followUp.tanggalMulaiFu;

    if (selisihHari(hariIni(), batas) < 0) {
      throw new BadRequestException(
        'Batas waktu FU tidak boleh lebih awal dari hari ini',
      );
    }
    if (mulai && selisihHari(mulai, batas) < 0) {
      throw new BadRequestException('Tanggal akhir FU tidak boleh sebelum tanggal mulai');
    }

    const diperbarui = await this.prisma.followUp.update({
      where: { id },
      data: {
        ...(dto.tanggalMulaiFu ? { tanggalMulaiFu: mulai } : {}),
        batasWaktuFu: batas,
        posBiaya: dto.posBiaya,
        ditetapkanOlehHcId: aktor.id,
        ditetapkanAt: new Date(),
        ...(dto.klinikId !== undefined ? { klinikId: dto.klinikId, namaKlinikManual: null } : {}),
        ...(followUp.status === StatusFollowUp.TERLAMBAT_RESCHEDULE
          ? { status: StatusFollowUp.MENUNGGU_TANGGAL }
          : {}),
      },
      include: FU_INCLUDE,
    });

    await this.notifikasi.kirimBanyak(
      this.notifikasi.duaKanal({
        tipe: TipeNotifikasiMcu.PILIHAN_TANGGAL_FU,
        refTabel: 'follow_up',
        refId: diperbarui.id,
        judul: 'Rentang waktu Follow Up diperbarui',
        pesan:
          'HC memperbarui waktu Follow Up Anda: ' +
          `${mulai ? `${formatTanggalIndonesia(mulai)} s/d ` : 'sampai '}${formatTanggalIndonesia(batas)}. ` +
          'Jadwal & klinik FU diajukan oleh Admin Dept Anda.',
        penerimaId: diperbarui.karyawan.akunId,
        penerimaEmail: diperbarui.karyawan.email,
      }),
    );

    return this.lengkapiStatusBatas(diperbarui);
  }

  /**
   * Admin Dept menetapkan tanggal & klinik FU di dalam rentang yang ditentukan
   * Dokter. HC dapat membantu sebagai cadangan. Klinik tujuan dikabari, lalu
   * mengupload hasil FU setelah tanggal pelaksanaan.
   */
  async pilihTanggal(id: number, dto: PilihTanggalFuDto, aktor: AktorMcu) {
    this.akses.wajibPeran(aktor, UserRole.ADMIN_DEPT, UserRole.HC);
    const followUp = await this.detail(id, aktor);
    if (this.akses.punyaPeran(aktor, UserRole.ADMIN_DEPT)) {
      await this.akses.wajibDepartemenSendiri(aktor, followUp.karyawan.departemenId);
    }

    if (followUp.status === StatusFollowUp.SELESAI || followUp.status === StatusFollowUp.TERLAKSANA) {
      throw new BadRequestException(
        followUp.status === StatusFollowUp.SELESAI
          ? 'Follow Up ini sudah ditutup'
          : 'Hasil Follow Up sudah diupload dan menunggu review Dokter',
      );
    }

    if (!followUp.batasWaktuFu) {
      throw new BadRequestException(
        'Rentang waktu Follow Up belum ditentukan Dokter / HC untuk kasus ini',
      );
    }

    const pilihan = tanggalSaja(dto.tanggalPilihanKaryawan);

    if (selisihHari(hariIni(), pilihan) < 0) {
      throw new BadRequestException(
        'Tanggal Follow Up tidak boleh di masa lalu',
      );
    }

    if (followUp.tanggalMulaiFu && selisihHari(followUp.tanggalMulaiFu, pilihan) < 0) {
      throw new BadRequestException(
        `Tanggal Follow Up paling cepat ${formatTanggalIndonesia(followUp.tanggalMulaiFu)} (sesuai rentang dari Dokter)`,
      );
    }

    if (selisihHari(pilihan, followUp.batasWaktuFu) < 0) {
      throw new BadRequestException(
        `Tanggal Follow Up melewati batas ${formatTanggalIndonesia(followUp.batasWaktuFu)}`,
      );
    }

    // Klinik dari daftar master, atau diketik manual bila tidak ada di daftar.
    // Tanpa pilihan baru: tetap memakai klinik sebelumnya (master atau manual).
    const namaKlinikManual = dto.klinikId
      ? null
      : dto.namaKlinikManual?.trim() || (followUp.klinik ? null : followUp.namaKlinikManual) || null;
    const klinikId = namaKlinikManual ? null : (dto.klinikId ?? followUp.klinik?.id ?? null);
    if (!klinikId && !namaKlinikManual) {
      throw new BadRequestException('Klinik tujuan Follow Up wajib dipilih atau diketik manual');
    }
    if (klinikId) {
      const klinik = await this.prisma.klinik.findUnique({
        where: { id: klinikId },
        select: { id: true, statusAktif: true },
      });
      if (!klinik || !klinik.statusAktif) {
        throw new BadRequestException('Klinik tidak ditemukan atau tidak aktif');
      }
    }

    const diperbarui = await this.prisma.followUp.update({
      where: { id },
      data: {
        tanggalPilihanKaryawan: pilihan,
        status: StatusFollowUp.TERJADWAL,
        klinikId,
        namaKlinikManual,
      },
      include: FU_INCLUDE,
    });

    const tanggalTeks = formatTanggalIndonesia(pilihan);
    const namaKlinik = diperbarui.klinik?.namaKlinik ?? diperbarui.namaKlinikManual ?? '-';

    // HC & karyawan: in-app (+ WA karyawan seperti biasa).
    const target = [
      ...(await this.notifikasi.penerimaPeran(UserRole.HC)),
      { penerimaId: diperbarui.karyawan.akunId, penerimaEmail: diperbarui.karyawan.email },
    ].filter((item) => item.penerimaId);

    await this.notifikasi.kirimBanyak(
      target.flatMap((item) =>
        this.notifikasi.duaKanal({
          tipe: TipeNotifikasiMcu.PILIHAN_TANGGAL_FU,
          refTabel: 'follow_up',
          refId: diperbarui.id,
          judul: `Jadwal Follow Up: ${diperbarui.karyawan.nama}`,
          pesan:
            `Follow Up siklus ke-${diperbarui.siklusKe} ${diperbarui.karyawan.nama} dijadwalkan ` +
            `${tanggalTeks} di ${namaKlinik}. Bawa surat rujukan dari Dokter.`,
          waAktif: item.penerimaId === diperbarui.karyawan.akunId,
          ...item,
        }),
      ),
    );

    // Klinik tujuan: in-app + WA ke nomor HP akun klinik.
    if (diperbarui.klinik?.akunId && diperbarui.klinik.terkoneksi) {
      await this.notifikasi.kirimBanyak(
        this.notifikasi.duaKanal({
          tipe: TipeNotifikasiMcu.PILIHAN_TANGGAL_FU,
          refTabel: 'follow_up',
          refId: diperbarui.id,
          penerimaId: diperbarui.klinik.akunId,
          judul: `Jadwal Follow Up di ${namaKlinik}`,
          pesan:
            `Ada jadwal Follow Up MCU di klinik Anda:\n` +
            `${diperbarui.karyawan.nama} (NIK ${diperbarui.karyawan.nik}, ` +
            `${diperbarui.karyawan.departemen.namaDepartemen}) - ${tanggalTeks}.\n\n` +
            'Setelah pemeriksaan, mohon upload hasilnya di menu Follow Up.',
        }),
      );
    }

    return this.lengkapiStatusBatas(diperbarui);
  }

  /** Reminder WA H-3 untuk jadwal FU yang ditetapkan Admin Dept. */
  async kirimReminderH3() {
    const targetTanggal = tambahHari(hariIni(), 3);
    const awal = tanggalSaja(targetTanggal);
    const akhir = new Date(awal.getTime() + 86_400_000);
    const daftar = await this.prisma.followUp.findMany({
      where: {
        status: StatusFollowUp.TERJADWAL,
        tanggalPilihanKaryawan: { gte: awal, lt: akhir },
      },
      include: FU_INCLUDE,
    });

    let terkirim = 0;
    for (const followUp of daftar) {
      const sudah = await this.prisma.logNotifikasiMcu.findFirst({
        where: {
          tipe: TipeNotifikasiMcu.PILIHAN_TANGGAL_FU,
          refTabel: 'reminder_fu_h3',
          refId: followUp.id,
          createdAt: { gte: tanggalSaja(hariIni()) },
        },
        select: { id: true },
      });
      if (sudah) continue;

      const tanggal = followUp.tanggalPilihanKaryawan;
      if (!tanggal) continue;
      const item = {
        tipe: TipeNotifikasiMcu.PILIHAN_TANGGAL_FU,
        refTabel: 'reminder_fu_h3',
        refId: followUp.id,
        judul: `Pengingat Follow Up H-3: ${followUp.karyawan.nama}`,
        pesan:
          `Follow Up MCU Anda dijadwalkan ${formatTanggalIndonesia(tanggal)}` +
          `${followUp.klinik ? ` di ${followUp.klinik.namaKlinik}` : ''}. ` +
          'Mohon hadir sesuai jadwal.',
        penerimaId: followUp.karyawan.akunId,
        penerimaEmail: followUp.karyawan.email,
        waNomor: followUp.karyawan.noTelepon,
        waNama: followUp.karyawan.nama,
        waAktif: true,
      };
      await this.notifikasi.kirimBanyak(this.notifikasi.duaKanal(item));
      terkirim += 1;
    }
    return { followUp: daftar.length, terkirim };
  }

  /**
   * Upload hasil FU oleh karyawan, klinik terkoneksi, HC, atau Admin Dept.
   * Hasil masuk antrean review ulang Dokter untuk melanjutkan loop.
   */
  async unggahHasil(id: number, file: Express.Multer.File, aktor: AktorMcu) {
    const followUp = await this.detail(id, aktor);
    const peran = this.akses.peranAktor(aktor);
    const petugas: UserRole[] = [
      UserRole.HC,
      UserRole.ADMIN_DEPT,
      UserRole.KLINIK,
    ];
    const olehPetugas = peran.some((item) => petugas.includes(item));

    if (!olehPetugas) {
      const karyawan = await this.akses.karyawanDariAkun(aktor);

      if (karyawan?.id !== followUp.karyawanId) {
        throw new ForbiddenException(
          'Anda hanya dapat mengupload hasil Follow Up milik sendiri',
        );
      }
    }

    if (followUp.status === StatusFollowUp.SELESAI) {
      throw new BadRequestException('Follow Up ini sudah ditutup');
    }

    if (followUp.status !== StatusFollowUp.TERJADWAL || !followUp.tanggalPilihanKaryawan) {
      throw new BadRequestException('Pilih dan tetapkan tanggal Follow Up sebelum mengupload hasil');
    }
    if (selisihHari(hariIni(), followUp.tanggalPilihanKaryawan) > 0) {
      throw new BadRequestException(
        `Follow Up baru dijadwalkan ${formatTanggalIndonesia(followUp.tanggalPilihanKaryawan)}. Upload hasil setelah pemeriksaan.`
      );
    }

    const path = this.berkas.simpan(file, 'hasil-follow-up');
    const tanggalSubmit = new Date();

    const hasil = await this.prisma.$transaction(async (tx) => {
      const dibuat = await tx.hasilFollowUp.create({
        data: {
          followUpId: followUp.id,
          tanggalSubmit,
          diunggahOlehId: aktor.id,
          tipePengunggah: this.akses.tipePengunggah(aktor),
          fileHasilFu: path,
          namaFileAsli: file.originalname ?? null,
          statusReview: StatusReview.MENUNGGU,
          retensiHapusAt: tambahBulan(tanggalSubmit, BULAN_RETENSI_DOKUMEN),
        },
      });

      await tx.followUp.update({
        where: { id: followUp.id },
        data: { status: StatusFollowUp.TERLAKSANA },
      });

      return dibuat;
    });

    // Dokter juga menerima WA ke nomor HP akunnya.
    const dokter = new Set(
      (await this.notifikasi.penerimaPeran(UserRole.DOKTER)).map((item) => item.penerimaId),
    );
    const target = [
      ...(await this.notifikasi.penerimaPeran(UserRole.HC)),
      ...(await this.notifikasi.penerimaPeran(UserRole.DOKTER)),
      ...(await this.notifikasi.penerimaPeran(UserRole.SHE)),
    ].filter((item) => item.penerimaId);

    await this.notifikasi.kirimBanyak(
      target.flatMap((item) =>
        this.notifikasi.duaKanal({
          tipe: TipeNotifikasiMcu.HASIL_FU,
          refTabel: 'hasil_follow_up',
          refId: hasil.id,
          judul: `Hasil Follow Up masuk: ${followUp.karyawan.nama}`,
          pesan:
            `Hasil Follow Up siklus ke-${followUp.siklusKe} atas nama ` +
            `${followUp.karyawan.nama} menunggu review ulang Dokter.`,
          waKeAkun: dokter.has(item.penerimaId),
          ...item,
        }),
      ),
    );

    return hasil;
  }

  /**
   * Hasil FU boleh diganti/dihapus selama belum direview ulang Dokter.
   * Petugas (HC/Admin Dept/Klinik) atau karyawan pengunggahnya sendiri.
   */
  private async hasilFuBolehDiubah(hasilId: number, aktor: AktorMcu) {
    const hasil = await this.prisma.hasilFollowUp.findUnique({
      where: { id: hasilId },
      include: { rekomendasiBaru: { select: { id: true } }, followUp: true },
    });
    if (!hasil) {
      throw new NotFoundException('Hasil Follow Up tidak ditemukan');
    }

    const peran = this.akses.peranAktor(aktor);
    const petugas = [UserRole.HC, UserRole.ADMIN_DEPT, UserRole.KLINIK].some((p) => peran.includes(p));
    if (!petugas && hasil.diunggahOlehId !== aktor.id) {
      throw new ForbiddenException('Anda hanya dapat mengubah hasil Follow Up yang Anda upload sendiri');
    }
    // Admin Dept hanya untuk FU departemennya sendiri (detail melempar 404 bila di luar).
    if ((await this.akses.departemenLingkup(aktor)) !== null) {
      await this.detail(hasil.followUpId, aktor);
    }

    if (hasil.rekomendasiBaru || hasil.statusReview === StatusReview.SELESAI) {
      throw new BadRequestException(
        'Hasil Follow Up sudah direview ulang Dokter. Hapus rekomendasinya dulu bila hasil perlu diganti.',
      );
    }
    return hasil;
  }

  async gantiFileHasil(hasilId: number, file: Express.Multer.File, aktor: AktorMcu) {
    const hasil = await this.hasilFuBolehDiubah(hasilId, aktor);
    if (!file) {
      throw new BadRequestException('File hasil Follow Up wajib diupload');
    }
    const path = this.berkas.simpan(file, 'hasil-follow-up');
    const tanggalSubmit = new Date();
    const diperbarui = await this.prisma.hasilFollowUp.update({
      where: { id: hasilId },
      data: {
        fileHasilFu: path,
        namaFileAsli: file.originalname ?? null,
        tanggalSubmit,
        diunggahOlehId: aktor.id,
        tipePengunggah: this.akses.tipePengunggah(aktor),
        statusReview: StatusReview.MENUNGGU,
        retensiHapusAt: tambahBulan(tanggalSubmit, BULAN_RETENSI_DOKUMEN),
        fileDihapusAt: null,
      },
    });
    this.berkas.hapus(hasil.fileHasilFu);
    return diperbarui;
  }

  /** Hapus hasil FU salah upload; status Follow Up dikembalikan bila tidak ada hasil lain. */
  async hapusHasil(hasilId: number, aktor: AktorMcu) {
    const hasil = await this.hasilFuBolehDiubah(hasilId, aktor);
    const followUp = hasil.followUp;

    await this.prisma.$transaction(async (tx) => {
      await tx.hasilFollowUp.delete({ where: { id: hasilId } });
      const sisa = await tx.hasilFollowUp.count({ where: { followUpId: followUp.id } });
      if (sisa === 0 && followUp.status === StatusFollowUp.TERLAKSANA) {
        await tx.followUp.update({
          where: { id: followUp.id },
          data: {
            status: followUp.tanggalPilihanKaryawan ? StatusFollowUp.TERJADWAL : StatusFollowUp.MENUNGGU_TANGGAL,
          },
        });
      }
    });
    this.berkas.hapus(hasil.fileHasilFu);
    return { message: 'Hasil Follow Up berhasil dihapus' };
  }

  /** File hasil FU mentah hanya untuk HC & Dokter. */
  async pathFileHasil(hasilId: number, aktor: AktorMcu) {
    this.akses.wajibBolehLihatFileMedis(aktor);

    const hasil = await this.prisma.hasilFollowUp.findUnique({
      where: { id: hasilId },
      include: {
        followUp: { select: { karyawan: { select: { id: true, nama: true, nik: true } } } },
      },
    });

    if (!hasil) {
      throw new NotFoundException('Hasil Follow Up tidak ditemukan');
    }

    if (hasil.fileDihapusAt) {
      throw new NotFoundException(
        'File sudah dihapus sesuai kebijakan retensi 6 bulan',
      );
    }

    await this.logAkses?.catat(aktor, 'HASIL_FU', hasilId, hasil.followUp?.karyawan ?? null);

    return this.berkas.resolveAbsolut(hasil.fileHasilFu);
  }

  /** Antrean hasil FU yang menunggu review ulang Dokter. */
  async antreanReviewUlang(aktor: AktorMcu) {
    this.akses.wajibPeran(aktor, UserRole.HC, UserRole.DOKTER);

    return this.prisma.hasilFollowUp.findMany({
      where: {
        statusReview: { in: [StatusReview.MENUNGGU, StatusReview.DIREVIEW] },
      },
      include: {
        followUp: {
          include: {
            karyawan: { select: { id: true, nik: true, nama: true } },
            rekomendasi: {
              select: {
                id: true,
                siklusKe: true,
                hasilMcuId: true,
                catatanMedisTerbatas: true,
              },
            },
          },
        },
      },
      orderBy: { tanggalSubmit: 'asc' },
    });
  }

  /**
   * Tandai FU terlewat batas dan reminder Admin Dept untuk penjadwalan ulang.
   * Inilah pengaman "loop FU -> FIT tanpa dead-end" (Keputusan R1).
   */
  async reminderFuTerlambat(id: number, dto: ReminderFuDto, aktor: AktorMcu) {
    this.akses.wajibPeran(aktor, UserRole.HC);

    const followUp = await this.detail(id, aktor);

    if (followUp.status === StatusFollowUp.SELESAI) {
      throw new BadRequestException('Follow Up ini sudah ditutup');
    }

    const batasBaru = dto.batasBaru ? tanggalSaja(dto.batasBaru) : null;
    if (batasBaru) {
      if (selisihHari(hariIni(), batasBaru) < 0) {
        throw new BadRequestException('Batas FU baru tidak boleh lebih awal dari hari ini');
      }
      if (followUp.tanggalMulaiFu && selisihHari(followUp.tanggalMulaiFu, batasBaru) < 0) {
        throw new BadRequestException('Batas FU baru tidak boleh sebelum tanggal mulai FU');
      }
    }

    const diperbarui = await this.prisma.followUp.update({
      where: { id },
      data: {
        ...(batasBaru ? { batasWaktuFu: batasBaru } : {}),
        status: StatusFollowUp.TERLAMBAT_RESCHEDULE,
        jumlahReminderHc: { increment: 1 },
        reminderTerakhirAt: new Date(),
      },
      include: FU_INCLUDE,
    });

    const target = [
      ...(await this.notifikasi.penerimaAdminDept(diperbarui.karyawan.departemen.namaDepartemen)),
      {
        penerimaId: diperbarui.karyawan.akunId,
        penerimaEmail: diperbarui.karyawan.email,
      },
    ].filter((item) => item.penerimaId);

    await this.notifikasi.kirimBanyak(
      target.flatMap((item) =>
        this.notifikasi.duaKanal({
          tipe: TipeNotifikasiMcu.REMINDER_FU_ULANG,
          refTabel: 'follow_up',
          refId: diperbarui.id,
          judul: `Follow Up terlambat: ${diperbarui.karyawan.nama}`,
          pesan:
            `Batas waktu Follow Up ${formatTanggalIndonesia(followUp.batasWaktuFu)} ` +
            'terlewat tanpa penutupan. Mohon Admin Dept menjadwalkan Follow Up ulang' +
            (batasBaru ? ` paling lambat ${formatTanggalIndonesia(batasBaru)}. ` : '. ') +
            `Reminder ke-${diperbarui.jumlahReminderHc}.` +
            (dto.catatan ? ` Catatan HC: ${dto.catatan.trim()}` : ''),
          ...item,
        }),
      ),
    );

    return this.lengkapiStatusBatas(diperbarui);
  }

  /** Tandai seluruh FU yang lewat batas sekaligus. */
  async tandaiSeluruhFuTerlambat(aktor: AktorMcu) {
    this.akses.wajibPeran(aktor, UserRole.HC);

    const terlambat = await this.prisma.followUp.findMany({
      where: {
        batasWaktuFu: { not: null, lt: hariIni() },
        status: {
          in: [StatusFollowUp.MENUNGGU_TANGGAL, StatusFollowUp.TERJADWAL],
        },
      },
      select: { id: true },
    });

    for (const item of terlambat) {
      await this.reminderFuTerlambat(item.id, {}, aktor);
    }

    return { diproses: terlambat.length };
  }

  /** FU ditutup saat rekomendasi ulang menyatakan FIT. */
  async tutup(id: number, tx?: Prisma.TransactionClient) {
    const klien = tx ?? this.prisma;

    return klien.followUp.update({
      where: { id },
      data: { status: StatusFollowUp.SELESAI, ditutupAt: new Date() },
    });
  }

  private lengkapiStatusBatas<
    T extends { batasWaktuFu: Date | null; status: StatusFollowUp },
  >(followUp: T) {
    const sisaHariBatas = followUp.batasWaktuFu
      ? selisihHari(hariIni(), followUp.batasWaktuFu)
      : null;

    return {
      ...followUp,
      sisaHariBatas,
      melewatiBatas:
        sisaHariBatas !== null &&
        sisaHariBatas < 0 &&
        followUp.status !== StatusFollowUp.SELESAI,
    };
  }
}
