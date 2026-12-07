// ==================================================
// FILE: backend/src/mcu/rekomendasi/mcu-rekomendasi.controller.ts
// FUNGSI: Endpoint review Dokter & penerusan rekomendasi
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
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import { StatusRekomendasi } from '@prisma/client';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import { TolakAkunKlinikGuard } from '../common/tolak-akun-klinik.guard';
import { RequireAccessKey } from '../../auth/require-access-key.decorator';
import { Aktor } from '../common/mcu-aktor';
import type { AktorMcu } from '../common/mcu-aktor';
import {
  McuRekomendasiService,
  SubmitRekomendasiDto,
  UbahRekomendasiDto,
} from './mcu-rekomendasi.service';

@Controller('mcu/rekomendasi')
@UseGuards(JwtAuthGuard, TolakAkunKlinikGuard)
@RequireAccessKey('HC_MCU')
export class McuRekomendasiController {
  constructor(private readonly service: McuRekomendasiService) {}

  @Get()
  daftar(
    @Aktor() aktor: AktorMcu,
    @Query('status') status?: StatusRekomendasi,
    @Query('karyawanId') karyawanId?: string,
    @Query('belumDiteruskan') belumDiteruskan?: string,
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
        belumDiteruskan: belumDiteruskan === 'true',
        bulan: bulan ? Number(bulan) : undefined,
        tahun: tahun ? Number(tahun) : undefined,
        cari: cari?.trim() || undefined,
        halaman,
        ukuranHalaman,
      },
      aktor,
    );
  }

  @Get('antrean-review')
  antreanReview(@Aktor() aktor: AktorMcu) {
    return this.service.antreanReview(aktor);
  }

  /** Ringkasan untuk akun karyawan - status FIT/FU saja. */
  @Get('saya')
  rekomendasiSaya(@Aktor() aktor: AktorMcu) {
    return this.service.rekomendasiKaryawan(aktor);
  }

  @Get(':id')
  detail(@Aktor() aktor: AktorMcu, @Param('id', ParseIntPipe) id: number) {
    return this.service.detailAdmin(id, aktor);
  }

  @Post('hasil/:hasilMcuId/submit')
  submit(
    @Aktor() aktor: AktorMcu,
    @Param('hasilMcuId', ParseIntPipe) hasilMcuId: number,
    @Body() dto: SubmitRekomendasiDto,
  ) {
    return this.service.submit(hasilMcuId, dto, aktor);
  }

  @Patch(':id')
  ubah(
    @Aktor() aktor: AktorMcu,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UbahRekomendasiDto,
  ) {
    return this.service.ubah(id, dto, aktor);
  }

  @Delete(':id')
  hapus(@Aktor() aktor: AktorMcu, @Param('id', ParseIntPipe) id: number) {
    return this.service.hapus(id, aktor);
  }

  @Post(':id/teruskan')
  teruskan(@Aktor() aktor: AktorMcu, @Param('id', ParseIntPipe) id: number) {
    return this.service.teruskanKeKaryawan(id, aktor);
  }

  @Get(':id/surat-rujukan')
  async suratRujukan(
    @Aktor() aktor: AktorMcu,
    @Param('id', ParseIntPipe) id: number,
    @Res() response: Response,
  ) {
    const path = await this.service.pathSuratRujukan(id, aktor);
    return response.sendFile(path);
  }

  /** Berkas pendukung: rekomendasi (PDF Dokter), cof, suk. */
  @Get(':id/berkas/:jenis')
  async berkas(
    @Aktor() aktor: AktorMcu,
    @Param('id', ParseIntPipe) id: number,
    @Param('jenis') jenis: string,
    @Res() response: Response,
  ) {
    const path = await this.service.pathBerkas(id, jenis, aktor);
    return response.sendFile(path);
  }
}
