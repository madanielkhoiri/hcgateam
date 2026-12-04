// ==================================================
// FILE: backend/src/mcu/klinik/mcu-klinik.service.ts
// FUNGSI: Master klinik provider MCU
// Referensi: Bagian 4.8 alur-workflow-mcu-periodik-v3.md
// ==================================================

import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PartialType } from '@nestjs/mapped-types';
import {
  IsBoolean,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
} from 'class-validator';
import { UserRole } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { PrismaService } from '../../prisma/prisma.service';

export class BuatKlinikDto {
  @IsString()
  @IsNotEmpty()
  namaKlinik: string;

  @IsOptional()
  @IsString()
  alamat?: string;

  @IsOptional()
  @IsString()
  picKlinik?: string;

  @IsOptional()
  @IsBoolean()
  terkoneksi?: boolean;

  /**
   * Akun login klinik. Bila klinik terkoneksi tapi akunId kosong, akun
   * ber-role Klinik Provider dibuat otomatis (lihat buatDataAkunOtomatis).
   */
  @IsOptional()
  @IsInt()
  akunId?: number;

  @IsOptional()
  @IsBoolean()
  statusAktif?: boolean;
}

export class UbahKlinikDto extends PartialType(BuatKlinikDto) {}

/** Password awal akun klinik yang dibuat otomatis (keputusan user). */
export const PASSWORD_AWAL_AKUN_KLINIK = '123456';

/** "KLINIK PRIMERA" -> "klinik.primera" */
export function usernameDariNamaKlinik(namaKlinik: string) {
  const dasar = namaKlinik
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '.')
    .replace(/^\.+|\.+$/g, '');
  return dasar || 'klinik';
}

const PILIH_AKUN = { select: { id: true, name: true, username: true, email: true } } as const;

@Injectable()
export class McuKlinikService {
  constructor(private readonly prisma: PrismaService) {}

  async daftar(filter: { terkoneksi?: boolean; hanyaAktif?: boolean }) {
    return this.prisma.klinik.findMany({
      where: {
        ...(filter.terkoneksi !== undefined
          ? { terkoneksi: filter.terkoneksi }
          : {}),
        ...(filter.hanyaAktif ? { statusAktif: true } : {}),
      },
      include: {
        akun: { select: { id: true, name: true, username: true, email: true } },
        _count: { select: { jadwalMcu: true } },
      },
      orderBy: [{ statusAktif: 'desc' }, { namaKlinik: 'asc' }],
    });
  }

  /**
   * Akun ber-role Klinik (dibuat di Manajemen Akun) untuk ditautkan ke
   * master klinik. `klinikTertaut` terisi bila akun sudah dipakai klinik lain.
   */
  async akunKlinik() {
    const akun = await this.prisma.user.findMany({
      where: { role: UserRole.KLINIK },
      select: {
        id: true,
        name: true,
        username: true,
        klinikDikelola: { select: { id: true, namaKlinik: true } },
      },
      orderBy: { name: 'asc' },
    });

    return akun.map(({ klinikDikelola, ...item }) => ({
      ...item,
      klinikTertaut: klinikDikelola[0] ?? null,
    }));
  }

  /** Akun yang ditautkan wajib ber-role Klinik dan belum dipakai klinik lain. */
  private async pastikanAkunKlinik(akunId: number, klinikId?: number) {
    const akun = await this.prisma.user.findUnique({
      where: { id: akunId },
      select: { role: true },
    });

    if (!akun || akun.role !== UserRole.KLINIK) {
      throw new BadRequestException(
        'Akun yang dipilih bukan akun ber-role Klinik Provider',
      );
    }

    const dipakai = await this.prisma.klinik.findFirst({
      where: { akunId, ...(klinikId ? { id: { not: klinikId } } : {}) },
      select: { namaKlinik: true },
    });

    if (dipakai) {
      throw new BadRequestException(
        `Akun ini sudah ditautkan ke ${dipakai.namaKlinik}`,
      );
    }
  }

  /** Username unik berbasis nama klinik: klinik.primera, klinik.primera2, ... */
  private async usernameUnik(namaKlinik: string) {
    const dasar = usernameDariNamaKlinik(namaKlinik);
    const terpakai = new Set(
      (
        await this.prisma.user.findMany({
          where: { username: { startsWith: dasar } },
          select: { username: true },
        })
      ).map((item) => item.username),
    );
    if (!terpakai.has(dasar)) return dasar;
    for (let urutan = 2; ; urutan++) {
      const calon = `${dasar}${urutan}`;
      if (!terpakai.has(calon)) return calon;
    }
  }

  /**
   * Data nested-create akun Klinik Provider untuk klinik terkoneksi yang
   * belum ditautkan akun. Dibuat dalam query yang sama dengan klinik
   * sehingga tidak ada akun yatim bila penyimpanan klinik gagal.
   */
  private async buatDataAkunOtomatis(namaKlinik: string) {
    const username = await this.usernameUnik(namaKlinik);
    return {
      username,
      data: {
        name: namaKlinik,
        username,
        passwordHash: await bcrypt.hash(PASSWORD_AWAL_AKUN_KLINIK, 12),
        role: UserRole.KLINIK,
        accessKeys: ['HC_MCU'],
        isActive: true,
      },
    };
  }

  async detail(id: number) {
    const klinik = await this.prisma.klinik.findUnique({
      where: { id },
      include: {
        akun: { select: { id: true, name: true, username: true, email: true } },
      },
    });

    if (!klinik) {
      throw new NotFoundException('Klinik tidak ditemukan');
    }

    return klinik;
  }

  async buat(dto: BuatKlinikDto) {
    const terkoneksi = dto.terkoneksi ?? false;
    const namaKlinik = dto.namaKlinik.trim();

    if (dto.akunId) {
      await this.pastikanAkunKlinik(dto.akunId);
    }

    const akunOtomatis =
      terkoneksi && !dto.akunId ? await this.buatDataAkunOtomatis(namaKlinik) : null;

    const klinik = await this.prisma.klinik.create({
      data: {
        namaKlinik,
        alamat: dto.alamat?.trim() || null,
        picKlinik: dto.picKlinik?.trim() || null,
        terkoneksi,
        statusAktif: dto.statusAktif ?? true,
        ...(akunOtomatis
          ? { akun: { create: akunOtomatis.data } }
          : dto.akunId
            ? { akun: { connect: { id: dto.akunId } } }
            : {}),
      },
      include: { akun: PILIH_AKUN },
    });

    return {
      ...klinik,
      akunBaru: akunOtomatis
        ? { username: akunOtomatis.username, passwordAwal: PASSWORD_AWAL_AKUN_KLINIK }
        : null,
    };
  }

  async ubah(id: number, dto: UbahKlinikDto) {
    const klinik = await this.detail(id);

    const terkoneksi = dto.terkoneksi ?? klinik.terkoneksi;
    const akunId = dto.akunId !== undefined ? dto.akunId : klinik.akunId;

    if (dto.akunId) {
      await this.pastikanAkunKlinik(dto.akunId, id);
    }

    const akunOtomatis =
      terkoneksi && !akunId
        ? await this.buatDataAkunOtomatis(dto.namaKlinik?.trim() || klinik.namaKlinik)
        : null;

    const hasil = await this.prisma.klinik.update({
      where: { id },
      data: {
        ...(dto.namaKlinik !== undefined
          ? { namaKlinik: dto.namaKlinik.trim() }
          : {}),
        ...(dto.alamat !== undefined
          ? { alamat: dto.alamat?.trim() || null }
          : {}),
        ...(dto.picKlinik !== undefined
          ? { picKlinik: dto.picKlinik?.trim() || null }
          : {}),
        ...(dto.terkoneksi !== undefined ? { terkoneksi: dto.terkoneksi } : {}),
        ...(akunOtomatis
          ? { akun: { create: akunOtomatis.data } }
          : dto.akunId
            ? { akun: { connect: { id: dto.akunId } } }
            : dto.akunId === null
              ? { akun: { disconnect: true } }
              : {}),
        ...(dto.statusAktif !== undefined
          ? { statusAktif: dto.statusAktif }
          : {}),
      },
      include: { akun: PILIH_AKUN },
    });

    return {
      ...hasil,
      akunBaru: akunOtomatis
        ? { username: akunOtomatis.username, passwordAwal: PASSWORD_AWAL_AKUN_KLINIK }
        : null,
    };
  }

  async hapus(id: number) {
    const klinik = await this.prisma.klinik.findUnique({
      where: { id },
      include: { _count: { select: { jadwalMcu: true } } },
    });

    if (!klinik) {
      throw new NotFoundException('Klinik tidak ditemukan');
    }

    if (klinik._count.jadwalMcu > 0) {
      throw new BadRequestException(
        'Klinik sudah dipakai pada jadwal MCU. Nonaktifkan saja klinik ini.',
      );
    }

    await this.prisma.klinik.delete({ where: { id } });

    return { message: 'Klinik berhasil dihapus' };
  }
}
