// ==================================================
// FILE: backend/src/auth/dto/update-profile.dto.ts
// FUNGSI: Validasi perubahan profil pengguna
// ==================================================

import {
  IsEmail,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';

export class UpdateProfileDto {
  @IsString()
  @IsNotEmpty()
  @MinLength(2)
  @MaxLength(100)
  name: string;

  @IsString()
  @IsNotEmpty()
  @MinLength(3)
  @MaxLength(50)
  username: string;

  /** Kosongkan ("") untuk menghapus email. */
  @IsOptional()
  @ValidateIf((_, nilai) => nilai !== '')
  @IsEmail({}, { message: 'Format email tidak valid' })
  @MaxLength(150)
  email?: string;

  /** Kosongkan ("") untuk menghapus nomor telepon. */
  @IsOptional()
  @ValidateIf((_, nilai) => nilai !== '')
  @Matches(/^\+?[0-9][0-9\s-]{7,19}$/, {
    message: 'Nomor telepon hanya boleh angka (boleh diawali +), 8-20 digit',
  })
  phoneNumber?: string;
}

// ==================================================
// SELESAI: backend/src/auth/dto/update-profile.dto.ts
// ==================================================
