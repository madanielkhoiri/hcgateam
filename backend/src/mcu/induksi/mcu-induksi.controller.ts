// ==================================================
// FILE: backend/src/mcu/induksi/mcu-induksi.controller.ts
// FUNGSI: Endpoint induksi ulang K3
// ==================================================

import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { StatusInduksiUlang } from '@prisma/client';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import { TolakAkunKlinikGuard } from '../common/tolak-akun-klinik.guard';
import { RequireAccessKey } from '../../auth/require-access-key.decorator';
import { Aktor } from '../common/mcu-aktor';
import type { AktorMcu } from '../common/mcu-aktor';
import {
  DaftarInduksiDto,
  DaftarInduksiTambahanDto,
  JadwalkanInduksiDto,
  McuInduksiService,
  SelesaikanInduksiDto,
} from './mcu-induksi.service';

@Controller('mcu/induksi-ulang')
@UseGuards(JwtAuthGuard, TolakAkunKlinikGuard)
@RequireAccessKey('HC_MCU')
export class McuInduksiController {
  constructor(private readonly service: McuInduksiService) {}

  @Get()
  daftar(
    @Aktor() aktor: AktorMcu,
    @Query('status') status?: StatusInduksiUlang,
    @Query('karyawanId') karyawanId?: string,
  ) {
    return this.service.daftar(
      {
        status,
        karyawanId: karyawanId ? Number(karyawanId) : undefined,
      },
      aktor,
    );
  }

  @Get('menunggu-pendaftaran')
  menungguPendaftaran(@Aktor() aktor: AktorMcu) {
    return this.service.menungguPendaftaran(aktor);
  }

  @Get(':id')
  detail(@Aktor() aktor: AktorMcu, @Param('id', ParseIntPipe) id: number) {
    return this.service.detailUntuk(id, aktor);
  }

  @Post('rekomendasi/:rekomendasiId/daftarkan')
  daftarkan(
    @Aktor() aktor: AktorMcu,
    @Param('rekomendasiId', ParseIntPipe) rekomendasiId: number,
    @Body() dto: DaftarInduksiDto,
  ) {
    return this.service.daftarkan(rekomendasiId, dto, aktor);
  }

  /** Induksi ulang tambahan tanpa MCU baru - khusus Admin HC & Admin Utama. */
  @Post('tambahan')
  daftarkanTambahan(@Aktor() aktor: AktorMcu, @Body() dto: DaftarInduksiTambahanDto) {
    return this.service.daftarkanTambahan(dto, aktor);
  }

  @Delete(':id')
  hapus(@Aktor() aktor: AktorMcu, @Param('id', ParseIntPipe) id: number) {
    return this.service.hapus(id, aktor);
  }

  @Post(':id/jadwalkan')
  jadwalkan(
    @Aktor() aktor: AktorMcu,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: JadwalkanInduksiDto,
  ) {
    return this.service.jadwalkan(id, dto, aktor);
  }

  @Post(':id/selesaikan')
  selesaikan(
    @Aktor() aktor: AktorMcu,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: SelesaikanInduksiDto,
  ) {
    return this.service.selesaikan(id, dto, aktor);
  }

  /** Tahap 1 karyawan dirumahkan: FIT dari sakit. */
  @Post('karyawan/:karyawanId/fit-sakit')
  tandaiFitSakit(
    @Aktor() aktor: AktorMcu,
    @Param('karyawanId', ParseIntPipe) karyawanId: number,
  ) {
    return this.service.tandaiFitSakit(karyawanId, aktor);
  }
}
