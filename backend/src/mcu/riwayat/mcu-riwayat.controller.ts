// ==================================================
// FILE: backend/src/mcu/riwayat/mcu-riwayat.controller.ts
// FUNGSI: Endpoint riwayat MCU lengkap per karyawan
// ==================================================

import { Controller, Get, Param, ParseIntPipe, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import { RequireAccessKey } from '../../auth/require-access-key.decorator';
import { Aktor } from '../common/mcu-aktor';
import type { AktorMcu } from '../common/mcu-aktor';
import { TolakAkunKlinikGuard } from '../common/tolak-akun-klinik.guard';
import { McuRiwayatService } from './mcu-riwayat.service';

@Controller('mcu/riwayat')
@UseGuards(JwtAuthGuard, TolakAkunKlinikGuard)
@RequireAccessKey('HC_MCU')
export class McuRiwayatController {
  constructor(private readonly service: McuRiwayatService) {}

  @Get('karyawan/:karyawanId')
  riwayat(@Aktor() aktor: AktorMcu, @Param('karyawanId', ParseIntPipe) karyawanId: number) {
    return this.service.riwayat(karyawanId, aktor);
  }
}
