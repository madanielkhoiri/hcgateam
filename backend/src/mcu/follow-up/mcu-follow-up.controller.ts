// ==================================================
// FILE: backend/src/mcu/follow-up/mcu-follow-up.controller.ts
// FUNGSI: Endpoint siklus Follow Up
// ==================================================

import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import type { Response } from 'express';
import { StatusFollowUp } from '@prisma/client';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import { RequireAccessKey } from '../../auth/require-access-key.decorator';
import { Aktor } from '../common/mcu-aktor';
import type { AktorMcu } from '../common/mcu-aktor';
import {
  McuFollowUpService,
  PilihTanggalFuDto,
  ReminderFuDto,
  TetapkanBatasFuDto,
} from './mcu-follow-up.service';

@Controller('mcu/follow-up')
@UseGuards(JwtAuthGuard)
@RequireAccessKey('HC_MCU')
export class McuFollowUpController {
  constructor(private readonly service: McuFollowUpService) {}

  @Get()
  daftar(
    @Aktor() aktor: AktorMcu,
    @Query('status') status?: StatusFollowUp,
    @Query('karyawanId') karyawanId?: string,
    @Query('terlambat') terlambat?: string,
    @Query('bulan') bulan?: string,
    @Query('tahun') tahun?: string,
    @Query('cari') cari?: string,
    @Query('halaman') halaman?: string,
    @Query('ukuranHalaman') ukuranHalaman?: string,
  ) {
    return this.service.daftar(
      {
        status,
        karyawanId: karyawanId ? Number(karyawanId) : undefined,
        terlambat: terlambat === 'true',
        bulan: bulan ? Number(bulan) : undefined,
        tahun: tahun ? Number(tahun) : undefined,
        cari: cari?.trim() || undefined,
        halaman,
        ukuranHalaman,
      },
      aktor,
    );
  }

  @Get('saya')
  followUpSaya(@Aktor() aktor: AktorMcu) {
    return this.service.followUpSaya(aktor);
  }

  @Get('antrean-review-ulang')
  antreanReviewUlang(@Aktor() aktor: AktorMcu) {
    return this.service.antreanReviewUlang(aktor);
  }

  @Post('tandai-terlambat')
  tandaiSeluruhTerlambat(@Aktor() aktor: AktorMcu) {
    return this.service.tandaiSeluruhFuTerlambat(aktor);
  }

  @Get(':id')
  detail(@Aktor() aktor: AktorMcu, @Param('id', ParseIntPipe) id: number) {
    return this.service.detail(id, aktor);
  }

  @Post(':id/batas-waktu')
  tetapkanBatas(
    @Aktor() aktor: AktorMcu,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: TetapkanBatasFuDto,
  ) {
    return this.service.tetapkanBatas(id, dto, aktor);
  }

  @Post(':id/pilih-tanggal')
  pilihTanggal(
    @Aktor() aktor: AktorMcu,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: PilihTanggalFuDto,
  ) {
    return this.service.pilihTanggal(id, dto, aktor);
  }

  @Post(':id/unggah-hasil')
  @UseInterceptors(FileInterceptor('file', { storage: memoryStorage() }))
  unggahHasil(
    @Aktor() aktor: AktorMcu,
    @Param('id', ParseIntPipe) id: number,
    @UploadedFile() file: Express.Multer.File,
  ) {
    return this.service.unggahHasil(id, file, aktor);
  }

  @Post(':id/unggah-hasil-saya')
  @UseInterceptors(FileInterceptor('file', { storage: memoryStorage() }))
  unggahHasilSaya(
    @Aktor() aktor: AktorMcu,
    @Param('id', ParseIntPipe) id: number,
    @UploadedFile() file: Express.Multer.File,
  ) {
    return this.service.unggahHasilSaya(id, file, aktor);
  }

  @Post(':id/reminder')
  reminder(
    @Aktor() aktor: AktorMcu,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: ReminderFuDto,
  ) {
    return this.service.reminderFuTerlambat(id, dto, aktor);
  }

  @Patch('hasil/:hasilId/file')
  @UseInterceptors(FileInterceptor('file', { storage: memoryStorage() }))
  gantiFileHasil(
    @Aktor() aktor: AktorMcu,
    @Param('hasilId', ParseIntPipe) hasilId: number,
    @UploadedFile() file: Express.Multer.File,
  ) {
    return this.service.gantiFileHasil(hasilId, file, aktor);
  }

  @Delete('hasil/:hasilId')
  hapusHasil(@Aktor() aktor: AktorMcu, @Param('hasilId', ParseIntPipe) hasilId: number) {
    return this.service.hapusHasil(hasilId, aktor);
  }

  /** File hasil FU mentah - hanya HC & Dokter. */
  @Get('hasil/:hasilId/file')
  async fileHasil(
    @Aktor() aktor: AktorMcu,
    @Param('hasilId', ParseIntPipe) hasilId: number,
    @Res() response: Response,
  ) {
    const path = await this.service.pathFileHasil(hasilId, aktor);
    return response.sendFile(path);
  }
}
