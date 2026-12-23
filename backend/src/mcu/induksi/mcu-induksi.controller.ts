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
  Res,
  UseGuards,
  UseInterceptors,
  UploadedFile,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import type { Response } from 'express';
import { StatusInduksiUlang } from '@prisma/client';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import { TolakAkunKlinikGuard } from '../common/tolak-akun-klinik.guard';
import { RequireAccessKey } from '../../auth/require-access-key.decorator';
import { Aktor } from '../common/mcu-aktor';
import type { AktorMcu } from '../common/mcu-aktor';
import {
  AjukanUlangInduksiDto,
  TambahBerkasInduksiDto,
  DaftarInduksiDto,
  DaftarInduksiTambahanDto,
  McuInduksiService,
  SelesaikanInduksiDto,
  TolakInduksiDto,
  UnggahBuktiInduksiDto,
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

  @Get('saya')
  daftarSaya(@Aktor() aktor: AktorMcu) {
    return this.service.daftarSaya(aktor);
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

  /** Admin Dept/HC: ajukan ulang / ubah tanggal (kembali menunggu persetujuan SHE). */
  @Post(':id/ajukan-ulang')
  ajukanUlang(
    @Aktor() aktor: AktorMcu,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: AjukanUlangInduksiDto,
  ) {
    return this.service.ajukanUlang(id, dto, aktor);
  }

  /** SHE: setujui jadwal yang diajukan. */
  @Post(':id/setujui-jadwal')
  setujuiJadwal(@Aktor() aktor: AktorMcu, @Param('id', ParseIntPipe) id: number) {
    return this.service.setujuiJadwal(id, aktor);
  }

  /** SHE: tolak jadwal yang diajukan (alasan wajib). */
  @Post(':id/tolak-jadwal')
  tolakJadwal(
    @Aktor() aktor: AktorMcu,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: TolakInduksiDto,
  ) {
    return this.service.tolakJadwal(id, dto, aktor);
  }

  /** Admin Dept/HC: upload bukti pelaksanaan induksi. */
  @Post(':id/bukti')
  unggahBukti(
    @Aktor() aktor: AktorMcu,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UnggahBuktiInduksiDto,
  ) {
    return this.service.unggahBukti(id, dto, aktor);
  }

  @Post(':id/berkas')
  tambahBerkas(
    @Aktor() aktor: AktorMcu,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: TambahBerkasInduksiDto,
  ) {
    return this.service.tambahLampiran(id, dto.paths, dto.keterangan, aktor);
  }

  /** Karyawan Operator dapat mengunggah SIM/JMO setelah pengajuan tercatat. */
  @Post(':id/berkas-operator/:jenis')
  @UseInterceptors(FileInterceptor('file', { storage: memoryStorage() }))
  unggahBerkasOperator(
    @Aktor() aktor: AktorMcu,
    @Param('id', ParseIntPipe) id: number,
    @Param('jenis') jenis: string,
    @UploadedFile() file: Express.Multer.File,
  ) {
    return this.service.unggahBerkasOperator(id, jenis, file, aktor);
  }

  /** SHE: tolak bukti pelaksanaan (alasan wajib) - Admin Dept upload ulang. */
  @Post(':id/tolak-bukti')
  tolakBukti(
    @Aktor() aktor: AktorMcu,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: TolakInduksiDto,
  ) {
    return this.service.tolakBukti(id, dto, aktor);
  }

  /** Buka lampiran pengajuan / bukti pelaksanaan. */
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

  /** SHE: setujui bukti pelaksanaan -> SELESAI & masa berlaku MCU diperbarui. */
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
