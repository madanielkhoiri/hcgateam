// ==================================================
// FILE: backend/src/mcu/surat/mcu-surat-klinik.controller.ts
// FUNGSI: Menu "Surat Pengantar" untuk akun Klinik - melihat dan mengunduh
//         surat pengantar yang ditujukan ke kliniknya saja (read-only).
//         Dipisah dari McuSuratController yang menolak semua akun Klinik.
// ==================================================

import { Controller, Get, Param, ParseIntPipe, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import { RequireAccessKey } from '../../auth/require-access-key.decorator';
import { Aktor } from '../common/mcu-aktor';
import type { AktorMcu } from '../common/mcu-aktor';
import { McuSuratService } from './mcu-surat.service';

@Controller('mcu/surat-pengantar-klinik')
@UseGuards(JwtAuthGuard)
@RequireAccessKey('HC_MCU')
export class McuSuratKlinikController {
  constructor(private readonly service: McuSuratService) {}

  @Get()
  daftar(@Aktor() aktor: AktorMcu) {
    return this.service.daftarUntukKlinik(aktor);
  }

  @Get(':id/pdf')
  async pdf(
    @Aktor() aktor: AktorMcu,
    @Param('id', ParseIntPipe) id: number,
    @Res() response: Response,
  ) {
    const path = await this.service.pathPdfUntukKlinik(id, aktor);
    return response.sendFile(path);
  }
}
