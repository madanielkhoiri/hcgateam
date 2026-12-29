import { Type } from 'class-transformer';
import { IsArray, IsDateString, IsEnum, IsNotEmpty, IsNumber, IsOptional, IsString, Min, ValidateNested } from 'class-validator';
import { ItemUnit, KategoriRkb, KeteranganRkb, StatusRkb } from '@prisma/client';

export class BarangRkbDto {
  @IsString()
  @IsNotEmpty()
  namaBarang: string;

  @IsOptional()
  @IsString()
  spesifikasi?: string;

  @Type(() => Number)
  @IsNumber()
  @Min(0.01)
  qty: number;

  @IsEnum(ItemUnit)
  satuan: ItemUnit;

  @IsOptional()
  @IsEnum(KeteranganRkb)
  keterangan?: KeteranganRkb;

  @IsOptional()
  @IsString()
  alasanKondisi?: string;

  @IsOptional()
  @IsEnum(StatusRkb)
  status?: StatusRkb;
}

export class SimpanMonitoringRkbDto {
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  projectId: number;

  @IsDateString()
  tanggal: string;

  @IsString()
  @IsNotEmpty()
  nomorRkb: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  requestBy?: string;

  @IsEnum(StatusRkb)
  status: StatusRkb;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => BarangRkbDto)
  barang?: BarangRkbDto[];
}

export class SimpanProjectRkbDto {
  @IsString()
  @IsNotEmpty()
  namaProject: string;

  @IsEnum(KategoriRkb)
  kategori: KategoriRkb;
}

export class TambahBarangRkbDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => BarangRkbDto)
  barang: BarangRkbDto[];
}

export class UbahStatusRkbDto {
  @IsEnum(StatusRkb)
  status: StatusRkb;
}

export class UbahKeteranganRkbDto {
  @IsOptional()
  @IsEnum(KeteranganRkb)
  keterangan?: KeteranganRkb | null;

  @IsOptional()
  @IsString()
  alasanKondisi?: string;
}
