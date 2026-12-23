// ==================================================
// FILE: backend/src/eprom/tender/eprom-tender.controller.ts
// FUNGSI: Endpoint Tender, Undangan Tender, dan Klasifikasi & Evaluasi (SPH)
// ==================================================

import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  UploadedFiles,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { AnyFilesInterceptor, FilesInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import { RequireAccessKey } from '../../auth/require-access-key.decorator';
import { EpromAksesService } from '../common/eprom-akses.service';
import { Aktor } from '../common/eprom-aktor';
import type { AktorEprom } from '../common/eprom-aktor';
import {
  BuatTenderDto,
  EpromTenderService,
  KirimUndanganDto,
  UbahTenderDto,
  UbahStatusInternalDto,
} from './eprom-tender.service';

@Controller('eprom/tender')
@UseGuards(JwtAuthGuard)
@RequireAccessKey('CIVIL_PROJECT')
export class EpromTenderController {
  constructor(
    private readonly service: EpromTenderService,
    private readonly akses: EpromAksesService,
  ) {}

  @Get()
  daftar() {
    return this.service.daftar();
  }

  @Get(':id')
  detail(@Param('id', ParseIntPipe) id: number) {
    return this.service.detail(id);
  }

  @Post()
  buat(@Aktor() aktor: AktorEprom, @Body() dto: BuatTenderDto) {
    this.akses.wajibOwner(aktor);
    return this.service.buat(dto);
  }

  @Patch(':id')
  ubah(
    @Aktor() aktor: AktorEprom,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UbahTenderDto,
  ) {
    this.akses.wajibOwner(aktor);
    return this.service.ubah(id, dto);
  }

  @Patch(':id/internal-status')
  ubahStatusInternal(
    @Aktor() aktor: AktorEprom,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UbahStatusInternalDto,
  ) {
    this.akses.wajibOwner(aktor);
    return this.service.ubahStatusInternal(id, dto.aktif);
  }

  @Delete(':id')
  hapus(@Aktor() aktor: AktorEprom, @Param('id', ParseIntPipe) id: number) {
    this.akses.wajibOwner(aktor);
    return this.service.hapus(id);
  }

  /** Lampiran per vendor dikirim dengan fieldname `files_<vendorId>` (bisa lebih dari satu per vendor). */
  @Post(':id/undangan')
  @UseInterceptors(AnyFilesInterceptor({ storage: memoryStorage() }))
  kirimUndangan(
    @Aktor() aktor: AktorEprom,
    @Param('id', ParseIntPipe) id: number,
    @Body('vendorIds') vendorIdsRaw: string,
    @UploadedFiles() files?: Express.Multer.File[],
  ) {
    this.akses.wajibOwner(aktor);

    const vendorIds = (vendorIdsRaw ?? '')
      .split(',')
      .map((value) => Number(value.trim()))
      .filter((value) => Number.isInteger(value) && value > 0);

    if (vendorIds.length === 0) {
      throw new BadRequestException('Pilih minimal satu vendor untuk diundang');
    }

    const filesPerVendor = new Map<number, Express.Multer.File[]>();

    for (const file of files ?? []) {
      const match = /^files_(\d+)$/.exec(file.fieldname);

      if (!match) {
        continue;
      }

      const vendorId = Number(match[1]);
      const list = filesPerVendor.get(vendorId) ?? [];
      list.push(file);
      filesPerVendor.set(vendorId, list);
    }

    return this.service.kirimUndangan(id, { vendorIds } as KirimUndanganDto, filesPerVendor);
  }

  @Delete(':id/undangan/:vendorId')
  hapusUndangan(
    @Aktor() aktor: AktorEprom,
    @Param('id', ParseIntPipe) id: number,
    @Param('vendorId', ParseIntPipe) vendorId: number,
  ) {
    this.akses.wajibOwner(aktor);
    return this.service.hapusUndangan(id, vendorId);
  }

  @Post(':id/sph/:vendorId')
  @UseInterceptors(FilesInterceptor('file', 50, { storage: memoryStorage() }))
  async buatRoundSph(
    @Aktor() aktor: AktorEprom,
    @Param('id', ParseIntPipe) id: number,
    @Param('vendorId', ParseIntPipe) vendorId: number,
    @Body('hargaPenawaran') hargaPenawaranRaw: string | undefined,
    @UploadedFiles() files?: Express.Multer.File[],
  ) {
    await this.akses.wajibVendorSendiri(aktor, vendorId);
    return this.service.buatRoundSph(aktor, id, vendorId, files ?? [], parseHarga(hargaPenawaranRaw));
  }

  @Patch(':id/sph/:vendorId/:roundId')
  @UseInterceptors(FilesInterceptor('file', 50, { storage: memoryStorage() }))
  async ubahRoundSph(
    @Aktor() aktor: AktorEprom,
    @Param('id', ParseIntPipe) id: number,
    @Param('vendorId', ParseIntPipe) vendorId: number,
    @Param('roundId', ParseIntPipe) roundId: number,
    @Body('hargaPenawaran') hargaPenawaranRaw: string | undefined,
    @UploadedFiles() files?: Express.Multer.File[],
  ) {
    // Owner boleh mengubah SPH vendor manapun; akun Vendor cuma boleh
    // mengubah SPH miliknya sendiri (tidak boleh menghapus).
    await this.akses.wajibVendorSendiri(aktor, vendorId);
    return this.service.ubahRoundSph(id, vendorId, roundId, files ?? [], parseHarga(hargaPenawaranRaw));
  }

  @Delete(':id/sph/:vendorId/:roundId')
  hapusRoundSph(
    @Aktor() aktor: AktorEprom,
    @Param('id', ParseIntPipe) id: number,
    @Param('vendorId', ParseIntPipe) vendorId: number,
    @Param('roundId', ParseIntPipe) roundId: number,
  ) {
    this.akses.wajibOwner(aktor);
    return this.service.hapusRoundSph(id, vendorId, roundId);
  }

  @Post(':id/finalisasi')
  finalisasiTender(@Aktor() aktor: AktorEprom, @Param('id', ParseIntPipe) id: number) {
    this.akses.wajibOwner(aktor);
    return this.service.finalisasiTender(id);
  }

  @Post(':id/tetapkan-pemenang/:vendorId')
  tetapkanPemenang(
    @Aktor() aktor: AktorEprom,
    @Param('id', ParseIntPipe) id: number,
    @Param('vendorId', ParseIntPipe) vendorId: number,
  ) {
    this.akses.wajibOwner(aktor);
    return this.service.tetapkanPemenang(id, vendorId);
  }

  @Post(':id/buka-kembali-negosiasi')
  bukaKembaliNegosiasi(@Aktor() aktor: AktorEprom, @Param('id', ParseIntPipe) id: number) {
    this.akses.wajibOwner(aktor);
    return this.service.bukaKembaliNegosiasi(id);
  }
}

function parseHarga(raw: string | undefined): number | undefined {
  if (raw === undefined || raw === '') {
    return undefined;
  }

  const value = Number(raw);

  if (!Number.isFinite(value) || value <= 0) {
    throw new BadRequestException('Harga penawaran tidak valid');
  }

  return value;
}
