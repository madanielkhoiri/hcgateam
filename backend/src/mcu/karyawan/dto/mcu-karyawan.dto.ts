// ==================================================
// FILE: backend/src/mcu/karyawan/dto/mcu-karyawan.dto.ts
// FUNGSI: Validasi request master karyawan & departemen MCU
// ==================================================

import { PartialType } from '@nestjs/mapped-types';
import { GenderKaryawan, StatusKerja, StatusKesehatanDirumahkan } from '@prisma/client';
import {
  IsBoolean,
  IsDateString,
  IsEmail,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';

export class BuatDepartemenDto {
  @IsString()
  @IsNotEmpty()
  namaDepartemen: string;

  @IsOptional()
  @IsInt()
  adminAkunId?: number;

  @IsOptional()
  @IsBoolean()
  aktif?: boolean;
}

export class UbahDepartemenDto extends PartialType(BuatDepartemenDto) {}

export class BuatKaryawanDto {
  @IsString()
  @IsNotEmpty()
  nik: string;

  @IsString()
  @IsNotEmpty()
  nama: string;

  /** Dipakai otomatis memilih sapaan "Bapak"/"Ibu" di notifikasi WA tiket & travel. */
  @IsOptional()
  @IsEnum(GenderKaryawan)
  gender?: GenderKaryawan;

  @IsInt()
  departemenId: number;

  @IsOptional()
  @IsString()
  jabatan?: string;

  @IsOptional()
  @IsEmail({}, { message: 'Format email tidak valid' })
  email?: string;

  @IsOptional()
  @IsString()
  noTelepon?: string;

  @IsOptional()
  @IsDateString()
  tanggalLahir?: string;

  @IsOptional()
  @IsDateString()
  tanggalMcuTerakhir?: string;

  /** tanggal_mcu_berikutnya dihitung otomatis = expired - 3 bulan. */
  @IsOptional()
  @IsDateString()
  tanggalMcuExpired?: string;

  @IsOptional()
  @IsEnum(StatusKerja)
  statusKerja?: StatusKerja;

  @IsOptional()
  @IsEnum(StatusKesehatanDirumahkan)
  statusKesehatanDirumahkan?: StatusKesehatanDirumahkan;

  @IsOptional()
  @IsInt()
  akunId?: number;
}

export class UbahKaryawanDto extends PartialType(BuatKaryawanDto) {}

/** Nomor HP/WA karyawan - boleh diubah Admin Dept untuk departemennya. */
export class UbahNoTeleponDto {
  @IsString()
  @MaxLength(30, { message: 'Nomor HP maksimal 30 karakter' })
  @Matches(/^[0-9+\-\s()]*$/, { message: 'Nomor HP hanya boleh berisi angka, spasi, +, -, ( )' })
  noTelepon: string;
}

/** Pembaruan tanggal Expired Permit hasil impor tanpa mengubah data MCU lain. */
export class UbahExpiredPermitDto {
  @IsDateString()
  tanggalMcuExpired: string;
}

export class UbahStatusKerjaDto {
  @IsEnum(StatusKerja)
  statusKerja: StatusKerja;

  @IsOptional()
  @IsEnum(StatusKesehatanDirumahkan)
  statusKesehatanDirumahkan?: StatusKesehatanDirumahkan;
}
