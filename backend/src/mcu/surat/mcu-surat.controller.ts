// ==================================================
// FILE: backend/src/mcu/surat/mcu-surat.controller.ts
// FUNGSI: Endpoint surat pengantar MCU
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
import { StatusSuratPengantar } from '@prisma/client';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import { TolakAkunKlinikGuard } from '../common/tolak-akun-klinik.guard';
import { RequireAccessKey } from '../../auth/require-access-key.decorator';
import { Aktor } from '../common/mcu-aktor';
import type { AktorMcu } from '../common/mcu-aktor';
import { McuSuratService, TerbitkanSuratBatchDto } from './mcu-surat.service';

@Controller('mcu/surat-pengantar')
@UseGuards(JwtAuthGuard, TolakAkunKlinikGuard)
@RequireAccessKey('HC_MCU')
export class McuSuratController {
  constructor(private readonly service: McuSuratService) {}

  @Get()
  daftar(@Query('status') status?: StatusSuratPengantar) {
    return this.service.daftar({ status });
  }

  @Get('menunggu-terbit')
  jadwalMenungguSurat() {
    return this.service.jadwalMenungguSurat();
  }

  @Get(':id')
  detail(@Param('id', ParseIntPipe) id: number) {
    return this.service.detail(id);
  }

  @Post('terbitkan')
  terbitkan(@Aktor() aktor: AktorMcu, @Body() dto: TerbitkanSuratBatchDto) {
    return this.service.terbitkan(dto, aktor);
  }

  @Post(':id/cetak-ulang')
  cetakUlang(@Param('id', ParseIntPipe) id: number) {
    return this.service.cetakUlang(id);
  }

  @Delete(':id')
  hapus(@Aktor() aktor: AktorMcu, @Param('id', ParseIntPipe) id: number) {
    return this.service.hapus(id, aktor);
  }

  @Post(':id/kirim')
  kirim(@Aktor() aktor: AktorMcu, @Param('id', ParseIntPipe) id: number) {
    return this.service.kirim(id, aktor);
  }
}
