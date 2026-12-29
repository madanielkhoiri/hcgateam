// ==================================================
// FILE: backend/src/mcu/jadwal/mcu-jadwal.service.ts
// FUNGSI: Penjadwalan MCU, lock H-3 hari, override HC/Admin
// Referensi: Bagian 4.0, 4.2 & 4.9 alur-workflow-mcu-periodik-v3.md
// ==================================================

import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PartialType } from '@nestjs/mapped-types';
import {
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsEnum,
  IsInt,
  IsIn,
  MaxLength,
  IsNotEmpty,
  IsOptional,
  IsString,
  ValidateNested,
} from 'class-validator';
import { kodeMcuTersedia } from '../mcu-kode.util';
import { Type } from 'class-transformer';
import {
  GenderKaryawan,
  JenisMcu,
  Prisma,
  StatusKerja,
  StatusPendaftaran,
  TipeNotifikasiMcu,
  UserRole,
} from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { WhatsappService } from '../../whatsapp/whatsapp.service';
import { sapaanKaryawan } from '../../common/sapaan.util';
import { hasilHalaman, paramHalaman } from '../../common/pagination.util';
import { McuAksesService } from '../common/mcu-akses.service';
import { AktorMcu } from '../common/mcu-aktor';
import { HARI_LOCK_PENDAFTARAN, HARI_MIN_PENDAFTARAN } from '../mcu.constants';
import {
  formatTanggalIndonesia,
  hariIni,
  selisihHari,
  tambahHari,
  tanggalSaja,
} from '../mcu-date.util';
import { McuNotifikasiService } from '../notifikasi/mcu-notifikasi.service';

// ==================================================
// DTO
// ==================================================

export class BuatJadwalMcuDto {
  @IsInt()
  karyawanId: number;

  @IsDateString()
  tanggalMcu: string;

  @IsOptional()
  @IsEnum(JenisMcu)
  jenisMcu?: JenisMcu;

  @IsOptional()
  @IsInt()
  klinikId?: number;

  @IsOptional()
  @IsString()
  catatan?: string;
}

export class BuatJadwalBatchDto {
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => BuatJadwalMcuDto)
  jadwal: BuatJadwalMcuDto[];
}

export class UbahJadwalMcuDto extends PartialType(BuatJadwalMcuDto) {
  /** Wajib diisi HC saat mengubah jadwal yang sudah terkunci. */
  @IsOptional()
  @IsString()
  alasanPerubahanHc?: string;
}

export class BatalkanJadwalDto {
  @IsString()
  @IsNotEmpty()
  alasanPerubahanHc: string;
}

export class AturAntreanKlinikDto {
  @IsIn(['NOMOR', 'UMUM', 'BELUM_DIATUR'])
  tipeAntrean: 'NOMOR' | 'UMUM' | 'BELUM_DIATUR';

  @IsOptional()
  @IsString()
  @MaxLength(20)
  nomorAntrian?: string;
}

const JADWAL_INCLUDE = {
  karyawan: {
    select: {
      id: true,
      nik: true,
      nama: true,
      email: true,
      jabatan: true,
      statusKerja: true,
      tanggalMcuExpired: true,
      akunId: true,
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
  klinik: {
    select: { id: true, namaKlinik: true, terkoneksi: true, akunId: true },
  },
  suratPengantar: {
    select: {
      id: true,
      nomorSurat: true,
      status: true,
      tanggalTerbit: true,
      filePdf: true,
    },
  },
  hasilMcu: {
    select: { id: true, tanggalUpload: true, statusReview: true },
  },
  dibuatOleh: { select: { id: true, name: true } },
  diubahOlehHc: { select: { id: true, name: true } },
} satisfies Prisma.JadwalMcuInclude;

@Injectable()
export class McuJadwalService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly akses: McuAksesService,
    private readonly notifikasi: McuNotifikasiService,
    private readonly whatsapp: WhatsappService,
  ) {}

  // ==================================================
  // BACA
  // ==================================================

  /** Jadwal MCU milik akun sendiri, termasuk Admin Dept/PIC yang tertaut karyawan. */
  async jadwalSaya(aktor: AktorMcu) {
    const karyawan = await this.akses.karyawanDariAkun(aktor);
    if (!karyawan) throw new NotFoundException('Akun ini belum tertaut ke data karyawan manapun');
    return this.prisma.jadwalMcu.findMany({
      where: { karyawanId: karyawan.id },
      include: JADWAL_INCLUDE,
      orderBy: [{ tanggalMcu: 'desc' }, { id: 'desc' }],
    }).then((daftar) => daftar.map((jadwal) => this.lengkapiStatusLock(jadwal)));
  }

  async daftar(
    filter: {
      status?: StatusPendaftaran;
      jenisMcu?: JenisMcu;
      departemenId?: number;
      karyawanId?: number;
      dariTanggal?: string;
      sampaiTanggal?: string;
      cari?: string;
      halaman?: string;
      ukuranHalaman?: string;
    },
    aktor: AktorMcu,
  ) {
    // Karyawan biasa cuma boleh lihat jadwal miliknya sendiri — scoping ini
    // WAJIB dari sisi server (bukan percaya query param karyawanId dari
    // client) supaya tidak bisa lihat jadwal karyawan lain dengan cara
    // mengganti parameter di URL.
    const karyawanIdEfektif =
      this.akses.hanyaMilikSendiri(aktor)
        ? (await this.akses.karyawanDariAkun(aktor))?.id ?? -1
        : filter.karyawanId;
    // Akun Klinik hanya melihat karyawan yang dijadwalkan di kliniknya.
    const klinikId = await this.akses.klinikLingkup(aktor);
    // Admin Dept hanya melihat jadwal departemennya sendiri.
    const departemenId = this.akses.saringDepartemen(
      await this.akses.departemenLingkup(aktor),
      filter.departemenId,
    );

    const where = {
      ...(klinikId !== null ? { klinikId } : {}),
      ...(klinikId !== null
        ? {
            statusPendaftaran: {
              notIn: [StatusPendaftaran.SELESAI, StatusPendaftaran.DIBATALKAN],
              ...(filter.status ? { equals: filter.status } : {}),
            },
          }
        : filter.status
          ? { statusPendaftaran: filter.status }
          : {}),
      ...(filter.jenisMcu ? { jenisMcu: filter.jenisMcu } : {}),
      ...(departemenId !== undefined ? { departemenId } : {}),
      ...(karyawanIdEfektif ? { karyawanId: karyawanIdEfektif } : {}),
      ...(filter.dariTanggal || filter.sampaiTanggal
        ? {
            tanggalMcu: {
              ...(filter.dariTanggal
                ? { gte: tanggalSaja(filter.dariTanggal) }
                : {}),
              ...(filter.sampaiTanggal
                ? { lte: tanggalSaja(filter.sampaiTanggal) }
                : {}),
            },
          }
        : {}),
      // Pencarian: nama, NRP, atau kode MCU (mis. 30000020-26).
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
    };
    const param = paramHalaman(filter.halaman, filter.ukuranHalaman);

    const [daftar, total] = await Promise.all([
      this.prisma.jadwalMcu.findMany({
        where,
        include: JADWAL_INCLUDE,
        orderBy: [{ tanggalMcu: 'desc' }, { id: 'desc' }],
        skip: param.skip,
        take: param.take,
      }),
      this.prisma.jadwalMcu.count({ where }),
    ]);

    return hasilHalaman(
      daftar.map((jadwal) => this.lengkapiStatusLock(jadwal)),
      total,
      param,
    );
  }

  async detail(id: number, aktor: AktorMcu) {
    const jadwal = await this.prisma.jadwalMcu.findUnique({
      where: { id },
      include: JADWAL_INCLUDE,
    });

    if (!jadwal) {
      throw new NotFoundException('Jadwal MCU tidak ditemukan');
    }

    if (this.akses.hanyaMilikSendiri(aktor)) {
      const karyawan = await this.akses.karyawanDariAkun(aktor);

      if (!karyawan || jadwal.karyawanId !== karyawan.id) {
        throw new NotFoundException('Jadwal MCU tidak ditemukan');
      }
    }

    const klinikId = await this.akses.klinikLingkup(aktor);

    if (klinikId !== null && jadwal.klinikId !== klinikId) {
      throw new NotFoundException('Jadwal MCU tidak ditemukan');
    }

    if (this.akses.diLuarLingkup(await this.akses.departemenLingkup(aktor), jadwal.departemenId)) {
      throw new NotFoundException('Jadwal MCU tidak ditemukan');
    }

    return this.lengkapiStatusLock(jadwal);
  }

  /** Klinik hanya dapat mengatur antrean untuk jadwal di klinik yang tertaut ke akunnya. */
  async aturAntreanKlinik(id: number, dto: AturAntreanKlinikDto, aktor: AktorMcu) {
    this.akses.wajibPeran(aktor, UserRole.KLINIK);
    const jadwal = await this.prisma.jadwalMcu.findUnique({ where: { id } });
    if (!jadwal) throw new NotFoundException('Jadwal MCU tidak ditemukan');

    const klinikId = await this.akses.klinikLingkup(aktor);
    if (klinikId === null || klinikId < 0 || jadwal.klinikId !== klinikId) {
      throw new NotFoundException('Jadwal MCU tidak ditemukan');
    }
    if (jadwal.statusPendaftaran === StatusPendaftaran.DIBATALKAN) {
      throw new BadRequestException('Antrean tidak dapat diatur untuk jadwal yang dibatalkan');
    }

    const nomorAntrian = dto.tipeAntrean === 'NOMOR' ? dto.nomorAntrian?.trim() : null;
    if (dto.tipeAntrean === 'NOMOR' && !nomorAntrian) {
      throw new BadRequestException('Nomor antrean wajib diisi');
    }
    if (nomorAntrian) {
      const duplikat = await this.prisma.jadwalMcu.findFirst({
        where: {
          id: { not: id },
          klinikId,
          tanggalMcu: jadwal.tanggalMcu,
          nomorAntrian: { equals: nomorAntrian, mode: 'insensitive' },
          ikutAntreanUmum: false,
          statusPendaftaran: { not: StatusPendaftaran.DIBATALKAN },
        },
        select: { id: true },
      });
      if (duplikat) throw new BadRequestException('Nomor antrean tersebut sudah dipakai pada tanggal MCU ini');
    }

    return this.prisma.jadwalMcu.update({
      where: { id },
      data: {
        nomorAntrian,
        ikutAntreanUmum: dto.tipeAntrean === 'UMUM',
      },
      include: JADWAL_INCLUDE,
    });
  }

  // ==================================================
  // TULIS
  // ==================================================

  /** Admin Dept menentukan jadwal, lalu submit ke karyawan. Batas paling lambat H-1 (ADMIN bebas); jadwal di dalam masa H-3 langsung terkunci. */
  async buat(dto: BuatJadwalMcuDto, aktor: AktorMcu, kabarKlinik = true) {
    this.akses.wajibPeran(aktor, UserRole.ADMIN_DEPT, UserRole.HC);

    const karyawan = await this.prisma.karyawan.findUnique({
      where: { id: dto.karyawanId },
      include: { departemen: true },
    });

    if (!karyawan) {
      throw new NotFoundException('Karyawan tidak ditemukan');
    }

    await this.akses.wajibDepartemenSendiri(aktor, karyawan.departemenId);

    if (karyawan.statusKerja === StatusKerja.RESIGN) {
      throw new BadRequestException(
        'Karyawan berstatus resign tidak dapat dijadwalkan MCU',
      );
    }

    const tanggalMcu = tanggalSaja(dto.tanggalMcu);

    const olehAdmin = aktor.role === UserRole.ADMIN;

    if (!olehAdmin) {
      this.pastikanBatasPendaftaran(tanggalMcu);
    }

    const jadwalBerjalan = await this.prisma.jadwalMcu.findFirst({
      where: {
        karyawanId: dto.karyawanId,
        statusPendaftaran: {
          in: [StatusPendaftaran.DRAFT, StatusPendaftaran.TERKUNCI],
        },
      },
    });

    if (jadwalBerjalan) {
      throw new BadRequestException(
        `${karyawan.nama} masih memiliki jadwal MCU berjalan pada ${formatTanggalIndonesia(jadwalBerjalan.tanggalMcu)}`,
      );
    }

    if (dto.klinikId) {
      await this.pastikanKlinikAktif(dto.klinikId);
    }

    const kodeMcu = await kodeMcuTersedia(this.prisma, karyawan, tanggalMcu);

    const jadwal = await this.prisma.jadwalMcu.create({
      data: {
        kodeMcu,
        karyawanId: karyawan.id,
        departemenId: karyawan.departemenId,
        tanggalMcu,
        jenisMcu: dto.jenisMcu ?? JenisMcu.BERKALA,
        klinikId: dto.klinikId ?? null,
        statusPendaftaran: this.statusMenurutTanggal(tanggalMcu),
        tanggalLock: this.hitungTanggalLock(tanggalMcu),
        tanggalExpiredAcuan: karyawan.tanggalMcuExpired,
        catatan: dto.catatan?.trim() || null,
        dibuatOlehId: aktor.id,
      },
      include: JADWAL_INCLUDE,
    });

    await this.notifikasiJadwalBaru(jadwal);

    if (kabarKlinik) {
      await this.kabariKlinik([jadwal]);
    }

    return this.lengkapiStatusLock(jadwal);
  }

  /** Pendaftaran massal satu departemen dalam sekali submit. */
  async buatBatch(dto: BuatJadwalBatchDto, aktor: AktorMcu) {
    const berhasil: Awaited<ReturnType<McuJadwalService['buat']>>[] = [];
    const gagal: Array<{ karyawanId: number; alasan: string }> = [];

    for (const item of dto.jadwal) {
      try {
        // Klinik dikabari sekali per klinik sesudah semua jadwal dibuat.
        berhasil.push(await this.buat(item, aktor, false));
      } catch (error) {
        gagal.push({
          karyawanId: item.karyawanId,
          alasan:
            error instanceof Error ? error.message : 'Gagal membuat jadwal',
        });
      }
    }

    await this.kabariKlinik(berhasil);

    return { berhasil, gagal, totalBerhasil: berhasil.length };
  }

  /**
   * Sebelum terkunci: Admin Dept pemilik departemen boleh mengubah.
   * Sesudah terkunci: hanya HC (Keputusan #9), tercatat di diubah_oleh_hc.
   */
  async ubah(id: number, dto: UbahJadwalMcuDto, aktor: AktorMcu) {
    const jadwal = await this.prisma.jadwalMcu.findUnique({
      where: { id },
      include: { karyawan: { select: { nik: true, nama: true } } },
    });

    if (!jadwal) {
      throw new NotFoundException('Jadwal MCU tidak ditemukan');
    }

    if (jadwal.statusPendaftaran === StatusPendaftaran.SELESAI) {
      throw new BadRequestException(
        'Jadwal yang sudah selesai tidak dapat diubah',
      );
    }

    const terkunci = this.sudahTerkunci(jadwal);
    const olehHc = this.akses.punyaPeran(aktor, UserRole.HC);

    if (terkunci && !olehHc) {
      throw new ForbiddenException(
        'Jadwal sudah terkunci (H-3 hari). Hanya akun HC yang dapat mengubah.',
      );
    }

    if (!terkunci) {
      this.akses.wajibPeran(aktor, UserRole.ADMIN_DEPT, UserRole.HC);
      await this.akses.wajibDepartemenSendiri(aktor, jadwal.departemenId);
    }

    // Surat pengantar sudah dikirim ke klinik: isi surat harus tetap cocok.
    if (jadwal.suratPengantarId) {
      if (!olehHc) {
        throw new ForbiddenException(
          'Surat pengantar untuk jadwal ini sudah dikirim ke klinik. Perubahan hanya dapat dilakukan Admin HC.',
        );
      }
      if (dto.klinikId !== undefined && dto.klinikId !== jadwal.klinikId) {
        throw new BadRequestException(
          'Jadwal ini sudah masuk surat pengantar ke klinik lain. Hapus surat pengantarnya dulu bila klinik perlu diganti.',
        );
      }
    }

    const tanggalMcu = dto.tanggalMcu
      ? tanggalSaja(dto.tanggalMcu)
      : jadwal.tanggalMcu;

    if (dto.tanggalMcu && !olehHc) {
      this.pastikanBatasPendaftaran(tanggalMcu);
    }

    if (dto.klinikId) {
      await this.pastikanKlinikAktif(dto.klinikId);
    }

    // Kode MCU ikut tahun MCU: bila tahunnya berganti, kode diperbarui.
    const kodeMcu =
      !jadwal.kodeMcu || tanggalMcu.getUTCFullYear() !== jadwal.tanggalMcu.getUTCFullYear()
        ? await kodeMcuTersedia(this.prisma, jadwal.karyawan, tanggalMcu, id)
        : jadwal.kodeMcu;

    const diperbarui = await this.prisma.jadwalMcu.update({
      where: { id },
      data: {
        kodeMcu,
        ...(dto.tanggalMcu
          ? {
              tanggalMcu,
              tanggalLock: this.hitungTanggalLock(tanggalMcu),
              statusPendaftaran: this.statusMenurutTanggal(tanggalMcu),
            }
          : {}),
        ...(dto.jenisMcu !== undefined ? { jenisMcu: dto.jenisMcu } : {}),
        ...(dto.klinikId !== undefined ? { klinikId: dto.klinikId } : {}),
        ...(dto.catatan !== undefined
          ? { catatan: dto.catatan?.trim() || null }
          : {}),
        ...(terkunci && olehHc
          ? {
              diubahOlehHcId: aktor.id,
              diubahOlehHcAt: new Date(),
              alasanPerubahanHc: dto.alasanPerubahanHc?.trim() || null,
            }
          : {}),
      },
      include: JADWAL_INCLUDE,
    });

    if (dto.tanggalMcu) {
      await this.notifikasiJadwalBaru(diperbarui, true);
    }

    const klinikBerubah =
      dto.klinikId !== undefined && dto.klinikId !== jadwal.klinikId;
    const tanggalBerubah =
      !!dto.tanggalMcu && tanggalMcu.getTime() !== jadwal.tanggalMcu.getTime();
    if (klinikBerubah || tanggalBerubah) {
      await this.kabariKlinik([diperbarui], !klinikBerubah);
    }

    return this.lengkapiStatusLock(diperbarui);
  }

  /** Pembatalan jadwal terkunci hanya boleh oleh HC. */
  /**
   * Hapus permanen jadwal yang salah input. Ditolak bila hasil MCU sudah
   * diupload atau jadwal sudah masuk surat pengantar (hapus suratnya dulu).
   * Admin Dept hanya jadwal departemennya yang belum terkunci; HC semua.
   */
  async hapus(id: number, aktor: AktorMcu) {
    this.akses.wajibPeran(aktor, UserRole.ADMIN_DEPT, UserRole.HC);

    const jadwal = await this.prisma.jadwalMcu.findUnique({
      where: { id },
      include: { hasilMcu: { select: { id: true } } },
    });
    if (!jadwal) {
      throw new NotFoundException('Jadwal MCU tidak ditemukan');
    }
    if (jadwal.hasilMcu) {
      throw new BadRequestException(
        'Hasil MCU untuk jadwal ini sudah diupload. Hapus hasil MCU dulu bila jadwal salah.',
      );
    }
    if (jadwal.suratPengantarId) {
      throw new BadRequestException(
        'Jadwal ini sudah masuk surat pengantar. Hapus surat pengantarnya dulu, lalu hapus jadwal.',
      );
    }

    if (!this.akses.punyaPeran(aktor, UserRole.HC)) {
      await this.akses.wajibDepartemenSendiri(aktor, jadwal.departemenId);
      if (this.sudahTerkunci(jadwal)) {
        throw new ForbiddenException(
          'Jadwal sudah terkunci (H-3 hari). Hanya akun HC yang dapat menghapus.',
        );
      }
    }

    await this.prisma.jadwalMcu.delete({ where: { id } });
    return { message: 'Jadwal MCU berhasil dihapus' };
  }

  async batalkan(id: number, dto: BatalkanJadwalDto, aktor: AktorMcu) {
    this.akses.wajibPeran(aktor, UserRole.HC);

    const jadwal = await this.prisma.jadwalMcu.findUnique({ where: { id } });

    if (!jadwal) {
      throw new NotFoundException('Jadwal MCU tidak ditemukan');
    }

    if (jadwal.statusPendaftaran === StatusPendaftaran.SELESAI) {
      throw new BadRequestException(
        'Jadwal yang sudah selesai tidak dapat dibatalkan',
      );
    }

    return this.prisma.jadwalMcu.update({
      where: { id },
      data: {
        statusPendaftaran: StatusPendaftaran.DIBATALKAN,
        // Kode dilepas supaya jadwal pengganti di tahun yang sama memakai kode dasar.
        kodeMcu: null,
        dibatalkanAt: new Date(),
        diubahOlehHcId: aktor.id,
        diubahOlehHcAt: new Date(),
        alasanPerubahanHc: dto.alasanPerubahanHc.trim(),
      },
      include: JADWAL_INCLUDE,
    });
  }

  /**
   * Kunci seluruh jadwal yang sudah melewati tanggal lock, sekaligus kirim
   * WA reminder H-3 hari ke karyawan yang bersangkutan bahwa jadwalnya
   * sudah final. Dipanggil dari halaman HC atau penjadwal harian.
   */
  async kunciJadwalJatuhTempo() {
    const jadwalAkanTerkunci = await this.prisma.jadwalMcu.findMany({
      where: {
        statusPendaftaran: StatusPendaftaran.DRAFT,
        tanggalLock: { lte: hariIni() },
      },
      select: {
        id: true,
        tanggalMcu: true,
        tanggalLock: true,
        karyawan: { select: { nama: true, gender: true, noTelepon: true } },
      },
    });

    if (jadwalAkanTerkunci.length === 0) {
      return { terkunci: 0 };
    }

    await this.prisma.jadwalMcu.updateMany({
      where: { id: { in: jadwalAkanTerkunci.map((jadwal) => jadwal.id) } },
      data: { statusPendaftaran: StatusPendaftaran.TERKUNCI },
    });

    const tepatH3 = hariIni().getTime();
    await this.kirimWaReminderLock(
      jadwalAkanTerkunci.filter((jadwal) => jadwal.tanggalLock.getTime() === tepatH3),
    );

    return { terkunci: jadwalAkanTerkunci.length };
  }

  /** Reminder WA H-3 hari ke karyawan yang jadwalnya baru saja dikunci. */
  private async kirimWaReminderLock(
    daftar: Array<{
      tanggalMcu: Date;
      tanggalLock: Date;
      karyawan: { nama: string; gender: GenderKaryawan | null; noTelepon: string | null };
    }>,
  ): Promise<void> {
    if (!this.whatsapp.aktif) {
      return;
    }

    for (const jadwal of daftar) {
      const nomor = jadwal.karyawan.noTelepon;

      if (!nomor) {
        continue;
      }

      const pesan =
        `Halo ${sapaanKaryawan(jadwal.karyawan.gender)} *${jadwal.karyawan.nama}* 👋\n\n` +
        `*Reminder MCU Periodik* Anda\n\n` +
        `🗓️ Jadwal MCU: ${formatTanggalIndonesia(jadwal.tanggalMcu)}\n` +
        `🔒 Tinggal H-${HARI_LOCK_PENDAFTARAN} hari — jadwal ini sekarang *terkunci* dan tidak bisa diubah lagi kecuali oleh HC.\n\n` +
        'Mohon pastikan hadir sesuai jadwal, terima kasih 🙏';

      // Pakai device WA GA (default) dulu - device HC masih paket terbatas.
      await this.whatsapp.kirim(nomor, pesan, undefined, 'HC');
    }
  }

  /**
   * WA pengingat puasa ke karyawan yang MCU-nya BESOK. Sekali per jadwal
   * (ditandai reminderPuasaAt); yang gagal terkirim dicoba lagi di
   * putaran berikutnya hari yang sama.
   */
  async kirimReminderPuasaH1() {
    if (!this.whatsapp.aktif) {
      return { jadwal: 0, terkirim: 0 };
    }

    // Rentang 00:00–24:00 UTC tanggal besok (kolom @db.Date dibaca sebagai 00:00 UTC).
    const besok = tambahHari(hariIni(), 1);
    const awalBesok = new Date(Date.UTC(besok.getUTCFullYear(), besok.getUTCMonth(), besok.getUTCDate()));
    const daftar = await this.prisma.jadwalMcu.findMany({
      where: {
        tanggalMcu: { gte: awalBesok, lt: new Date(awalBesok.getTime() + 86_400_000) },
        statusPendaftaran: { in: [StatusPendaftaran.DRAFT, StatusPendaftaran.TERKUNCI] },
        reminderPuasaAt: null,
      },
      select: {
        id: true,
        tanggalMcu: true,
        karyawan: { select: { nama: true, gender: true, noTelepon: true } },
        klinik: { select: { namaKlinik: true, alamat: true } },
      },
    });

    let terkirim = 0;
    for (const jadwal of daftar) {
      const nomor = jadwal.karyawan.noTelepon;
      if (!nomor) continue;

      const klinik = jadwal.klinik
        ? `🏥 Klinik: ${jadwal.klinik.namaKlinik}\n` + (jadwal.klinik.alamat ? `📍 ${jadwal.klinik.alamat}\n` : '')
        : '';
      const pesan =
        `Halo ${sapaanKaryawan(jadwal.karyawan.gender)} *${jadwal.karyawan.nama}* 👋\n\n` +
        `*Pengingat MCU Besok*\n\n` +
        `🗓️ Jadwal MCU: ${formatTanggalIndonesia(jadwal.tanggalMcu)}\n` +
        klinik +
        `\n⚠️ *Wajib puasa 10–12 jam* sebelum pemeriksaan (mulai malam ini). ` +
        'Selama puasa hanya boleh minum air putih.\n\n' +
        'Terima kasih 🙏';

      // Pakai device WA GA (default) dulu - device HC masih paket terbatas.
      const ok = await this.whatsapp.kirim(nomor, pesan, undefined, 'HC');
      if (ok) {
        terkirim += 1;
        await this.prisma.jadwalMcu.update({ where: { id: jadwal.id }, data: { reminderPuasaAt: new Date() } });
      }
    }

    return { jadwal: daftar.length, terkirim };
  }

  // ==================================================
  // UTILITAS
  // ==================================================

  private hitungTanggalLock(tanggalMcu: Date): Date {
    const lock = tanggalSaja(tanggalMcu);
    lock.setUTCDate(lock.getUTCDate() - HARI_LOCK_PENDAFTARAN);
    return lock;
  }

  /** Pendaftaran paling lambat H-1 (tanggal pelaksanaan paling cepat besok). */
  private pastikanBatasPendaftaran(tanggalMcu: Date): void {
    const sisaHari = selisihHari(hariIni(), tanggalMcu);

    if (sisaHari < HARI_MIN_PENDAFTARAN) {
      throw new BadRequestException(
        `Pendaftaran MCU paling lambat H-${HARI_MIN_PENDAFTARAN} sebelum pelaksanaan (tanggal paling cepat besok)`,
      );
    }
  }

  private statusMenurutTanggal(tanggalMcu: Date): StatusPendaftaran {
    return selisihHari(hariIni(), tanggalMcu) <= HARI_LOCK_PENDAFTARAN
      ? StatusPendaftaran.TERKUNCI
      : StatusPendaftaran.DRAFT;
  }

  private sudahTerkunci(jadwal: {
    statusPendaftaran: StatusPendaftaran;
    tanggalLock: Date;
  }): boolean {
    if (jadwal.statusPendaftaran === StatusPendaftaran.TERKUNCI) {
      return true;
    }

    return selisihHari(hariIni(), jadwal.tanggalLock) <= 0;
  }

  private async pastikanKlinikAktif(klinikId: number) {
    const klinik = await this.prisma.klinik.findUnique({
      where: { id: klinikId },
    });

    if (!klinik) {
      throw new NotFoundException('Klinik tidak ditemukan');
    }

    if (!klinik.statusAktif) {
      throw new BadRequestException('Klinik sedang tidak aktif');
    }

    return klinik;
  }

  private lengkapiStatusLock<
    T extends {
      tanggalMcu: Date;
      tanggalLock: Date;
      statusPendaftaran: StatusPendaftaran;
    },
  >(jadwal: T) {
    return {
      ...jadwal,
      terkunci: this.sudahTerkunci(jadwal),
      sisaHariLock: selisihHari(hariIni(), jadwal.tanggalLock),
      sisaHariPelaksanaan: selisihHari(hariIni(), jadwal.tanggalMcu),
    };
  }

  /**
   * Kabari klinik tujuan (in-app + WA ke nomor HP akun klinik) tentang
   * jadwal MCU yang baru dibuat / diubah. Satu pesan per klinik; klinik
   * tanpa akun yang terkoneksi dilewati.
   */
  private async kabariKlinik(
    daftar: Array<
      Pick<
        Prisma.JadwalMcuGetPayload<{ include: typeof JADWAL_INCLUDE }>,
        'id' | 'tanggalMcu' | 'jenisMcu' | 'klinik' | 'karyawan' | 'departemen'
      >
    >,
    perubahan = false,
  ) {
    const perKlinik = new Map<number, typeof daftar>();
    for (const jadwal of daftar) {
      const klinik = jadwal.klinik;
      if (!klinik?.akunId || !klinik.terkoneksi) continue;
      perKlinik.set(klinik.id, [...(perKlinik.get(klinik.id) ?? []), jadwal]);
    }

    for (const kelompok of perKlinik.values()) {
      const klinik = kelompok[0].klinik!;
      const urut = [...kelompok].sort(
        (a, b) => a.tanggalMcu.getTime() - b.tanggalMcu.getTime(),
      );
      const rincian = urut
        .slice(0, 20)
        .map(
          (item, i) =>
            `${i + 1}. ${item.karyawan.nama} (NIK ${item.karyawan.nik}, ${item.departemen.namaDepartemen}) - ` +
            `${formatTanggalIndonesia(item.tanggalMcu)}, MCU ${item.jenisMcu.toLowerCase()}`,
        )
        .join('\n');
      const sisa = urut.length > 20 ? `\n... dan ${urut.length - 20} karyawan lainnya.` : '';

      await this.notifikasi.kirimBanyak(
        this.notifikasi.duaKanal({
          tipe: TipeNotifikasiMcu.JADWAL_MCU,
          refTabel: 'jadwal_mcu',
          refId: urut[0].id,
          penerimaId: klinik.akunId,
          judul: perubahan
            ? `Perubahan jadwal MCU di ${klinik.namaKlinik}`
            : `Jadwal MCU baru di ${klinik.namaKlinik} (${urut.length} karyawan)`,
          pesan:
            (perubahan
              ? 'Ada perubahan jadwal MCU karyawan di klinik Anda:\n'
              : 'Ada jadwal MCU karyawan baru di klinik Anda:\n') +
            rincian +
            sisa +
            '\n\nSurat pengantar menyusul dari HC. Hasil MCU dapat diupload melalui menu Hasil MCU.',
          waKeAkun: true,
        }),
      );
    }
  }

  /** Notifikasi jadwal ke Karyawan, dengan tembusan HC. */
  private async notifikasiJadwalBaru(
    jadwal: Prisma.JadwalMcuGetPayload<{ include: typeof JADWAL_INCLUDE }>,
    perubahan = false,
  ) {
    const judul = perubahan
      ? `Perubahan jadwal MCU ${jadwal.karyawan.nama}`
      : `Jadwal MCU ${jadwal.karyawan.nama}`;

    const sisaMasaBerlaku = jadwal.karyawan.tanggalMcuExpired
      ? selisihHari(hariIni(), jadwal.karyawan.tanggalMcuExpired)
      : null;
    const infoSisaMasaBerlaku = sisaMasaBerlaku === null
      ? ''
      : sisaMasaBerlaku > 0
        ? ` Sisa masa berlaku MCU sebelumnya ${sisaMasaBerlaku} hari.`
        : sisaMasaBerlaku === 0
          ? ' Masa berlaku MCU sebelumnya berakhir hari ini.'
          : ` Masa berlaku MCU sebelumnya sudah lewat ${Math.abs(sisaMasaBerlaku)} hari.`;

    const pesan =
      `MCU ${jadwal.jenisMcu.toLowerCase()} dijadwalkan pada ` +
      `${formatTanggalIndonesia(jadwal.tanggalMcu)}` +
      `${jadwal.klinik ? ` di ${jadwal.klinik.namaKlinik}` : ''}. ` +
      `Pendaftaran terkunci pada ${formatTanggalIndonesia(jadwal.tanggalLock)}.` +
      infoSisaMasaBerlaku;

    const isi = {
      tipe: TipeNotifikasiMcu.JADWAL_MCU,
      refTabel: 'jadwal_mcu',
      refId: jadwal.id,
      judul,
      pesan,
    };

    const target = [
      {
        penerimaId: jadwal.karyawan.akunId,
        penerimaEmail: jadwal.karyawan.email,
      },
      ...(await this.notifikasi.penerimaPeran(UserRole.HC)),
    ].filter((item) => item.penerimaId);

    await this.notifikasi.kirimBanyak(
      target.flatMap((item) => {
        const penerimaKaryawan = item.penerimaId === jadwal.karyawan.akunId;
        const isiPenerima = penerimaKaryawan
          ? isi
          : {
              ...isi,
              judul: `Surat pengantar MCU perlu disiapkan: ${jadwal.karyawan.nama}`,
              pesan:
                `Jadwal MCU ${jadwal.karyawan.nama} (NIK ${jadwal.karyawan.nik}) ` +
                `pada ${formatTanggalIndonesia(jadwal.tanggalMcu)} telah didaftarkan. ` +
                'HC mohon menyiapkan surat pengantar untuk klinik tujuan.',
            };
        return this.notifikasi.duaKanal({
          ...isiPenerima,
          ...item,
          waAktif: true,
          waKeAkun: !penerimaKaryawan,
        });
      }),
    );
  }
}
