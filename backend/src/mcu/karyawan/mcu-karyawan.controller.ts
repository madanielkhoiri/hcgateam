// ==================================================
// FILE: backend/src/mcu/karyawan/mcu-karyawan.controller.ts
// FUNGSI: Endpoint master karyawan, departemen, dan reminder H-3 bulan
// ==================================================

import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  NotFoundException,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { StatusKerja, UserRole } from '@prisma/client';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import { TolakAkunKlinikGuard } from '../common/tolak-akun-klinik.guard';
import { RequireAccessKey } from '../../auth/require-access-key.decorator';
import { McuAksesService } from '../common/mcu-akses.service';
import { Aktor } from '../common/mcu-aktor';
import type { AktorMcu } from '../common/mcu-aktor';
import {
  BuatDepartemenDto,
  BuatKaryawanDto,
  UbahDepartemenDto,
  UbahExpiredPermitDto,
  UbahKaryawanDto,
  UbahNoTeleponDto,
  UbahStatusKerjaDto,
} from './dto/mcu-karyawan.dto';
import { McuKaryawanService } from './mcu-karyawan.service';

@Controller('mcu')
@UseGuards(JwtAuthGuard)
@RequireAccessKey('HC_MCU')
export class McuKaryawanController {
  constructor(
    private readonly service: McuKaryawanService,
    private readonly akses: McuAksesService,
  ) {}

  // ==================================================
  // DEPARTEMEN
  // ==================================================

  @Get('departemen')
  daftarDepartemen() {
    return this.service.daftarDepartemen();
  }

  @Get('departemen/pic-mcu/akun')
  async daftarKandidatPicMcu(@Aktor() aktor: AktorMcu) {
    this.akses.wajibPeran(aktor, UserRole.HC);
    return this.service.daftarKandidatPicMcu();
  }

  @Put('departemen/:id/pic-mcu')
  async ubahPicMcu(
    @Aktor() aktor: AktorMcu,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: { akunIds?: number[] },
  ) {
    this.akses.wajibPeran(aktor, UserRole.HC);
    if (!dto || !Array.isArray(dto.akunIds) || dto.akunIds.some((akunId) => !Number.isInteger(akunId))) {
      throw new BadRequestException('Daftar PIC tidak valid');
    }
    return this.service.ubahPicMcu(id, dto.akunIds);
  }

  @Post('departemen')
  async buatDepartemen(
    @Aktor() aktor: AktorMcu,
    @Body() dto: BuatDepartemenDto,
  ) {
    this.akses.wajibPeran(aktor, UserRole.HC);
    return this.service.buatDepartemen(dto);
  }

  @Patch('departemen/:id')
  async ubahDepartemen(
    @Aktor() aktor: AktorMcu,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UbahDepartemenDto,
  ) {
    this.akses.wajibPeran(aktor, UserRole.HC);
    return this.service.ubahDepartemen(id, dto);
  }

  @Delete('departemen/:id')
  async hapusDepartemen(
    @Aktor() aktor: AktorMcu,
    @Param('id', ParseIntPipe) id: number,
  ) {
    this.akses.wajibPeran(aktor, UserRole.HC);
    return this.service.hapusDepartemen(id);
  }

  // ==================================================
  // KARYAWAN
  // ==================================================

  @Get('karyawan')
  @UseGuards(TolakAkunKlinikGuard)
  async daftarKaryawan(
    @Aktor() aktor: AktorMcu,
    @Query('departemenId') departemenId?: string,
    @Query('statusKerja') statusKerja?: StatusKerja,
    @Query('cari') cari?: string,
    @Query('halaman') halaman?: string,
    @Query('ukuranHalaman') ukuranHalaman?: string,
    @Query('urut') urut?: string,
    @Query('masaMcu') masaMcu?: string,
  ) {
    const lingkup = await this.lingkupKaryawan(aktor);
    return this.service.daftarKaryawan({
      departemenId: this.akses.saringDepartemen(
        lingkup.departemen,
        departemenId ? Number(departemenId) : undefined,
      ),
      karyawanId: lingkup.karyawanSendiri,
      statusKerja,
      cari: cari?.trim() || undefined,
      halaman: halaman ? Number(halaman) : undefined,
      ukuranHalaman: ukuranHalaman ? Number(ukuranHalaman) : undefined,
      urutExpired: urut === 'expired',
      masaMcu: masaMcu || undefined,
    });
  }

  /** Ringkasan masa berlaku MCU per departemen (HC semua, Admin Dept departemennya). */
  @Get('karyawan/ringkasan-masa')
  @UseGuards(TolakAkunKlinikGuard)
  async ringkasanMasaMcu(@Aktor() aktor: AktorMcu) {
    this.akses.wajibPeran(aktor, UserRole.HC, UserRole.ADMIN_DEPT);
    const lingkup = await this.akses.departemenLingkup(aktor);
    return this.service.ringkasanMasaMcu(lingkup ? { in: lingkup } : undefined);
  }

  @Get('karyawan/jatuh-tempo')
  @UseGuards(TolakAkunKlinikGuard)
  async karyawanJatuhTempo(
    @Aktor() aktor: AktorMcu,
    @Query('hariKeDepan') hariKeDepan?: string,
  ) {
    this.akses.wajibPeran(aktor, UserRole.HC, UserRole.ADMIN_DEPT);
    const lingkup = await this.akses.departemenLingkup(aktor);
    const daftar = await this.service.karyawanJatuhTempo(
      hariKeDepan ? Number(hariKeDepan) : 0,
    );
    return lingkup ? daftar.filter((item) => lingkup.includes(item.departemenId)) : daftar;
  }

  /**
   * Data karyawan MCU: HC/Dokter/SHE semua, Admin Dept hanya departemen
   * pada akunnya, akun lain (Karyawan) hanya dirinya sendiri.
   */
  private async lingkupKaryawan(aktor: AktorMcu) {
    const departemen = await this.akses.departemenLingkup(aktor);
    const petugas = this.akses.punyaPeran(
      aktor,
      UserRole.HC,
      UserRole.DOKTER,
      UserRole.SHE,
      UserRole.ADMIN_DEPT,
    );
    const karyawanSendiri = petugas
      ? undefined
      : ((await this.akses.karyawanDariAkun(aktor))?.id ?? -1);
    return { departemen, karyawanSendiri };
  }

  @Post('karyawan/kirim-reminder')
  async kirimReminder(@Aktor() aktor: AktorMcu) {
    this.akses.wajibPeran(aktor, UserRole.HC);
    return this.service.jalankanReminderJatuhTempo();
  }

  @Get('karyawan/:id')
  @UseGuards(TolakAkunKlinikGuard)
  async detailKaryawan(@Aktor() aktor: AktorMcu, @Param('id', ParseIntPipe) id: number) {
    const lingkup = await this.lingkupKaryawan(aktor);
    const karyawan = await this.service.detailKaryawan(id);
    if (
      (lingkup.karyawanSendiri !== undefined && karyawan.id !== lingkup.karyawanSendiri) ||
      this.akses.diLuarLingkup(lingkup.departemen, karyawan.departemenId)
    ) {
      throw new NotFoundException('Karyawan tidak ditemukan');
    }
    return karyawan;
  }

  /** Cek nomor WhatsApp karyawan langsung ke Fonnte. */
  @Post('karyawan/:id/cek-wa')
  async cekStatusWa(
    @Aktor() aktor: AktorMcu,
    @Param('id', ParseIntPipe) id: number,
  ) {
    this.akses.wajibPeran(aktor, UserRole.HC);
    return this.service.cekStatusWa(id);
  }

  @Post('karyawan')
  async buatKaryawan(@Aktor() aktor: AktorMcu, @Body() dto: BuatKaryawanDto) {
    this.akses.wajibPeran(aktor, UserRole.HC);
    return this.service.buatKaryawan(dto);
  }

  @Patch('karyawan/:id')
  async ubahKaryawan(
    @Aktor() aktor: AktorMcu,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UbahKaryawanDto,
  ) {
    this.akses.wajibPeran(aktor, UserRole.HC);
    return this.service.ubahKaryawan(id, dto);
  }

  /**
   * Ubah nomor HP/WA karyawan langsung dari tabel Database Karyawan di halaman
   * Jadwal. Admin Dept hanya untuk karyawan departemennya; tersimpan ke data
   * karyawan utama.
   */
  @Patch('karyawan/:id/no-telepon')
  async ubahNoTelepon(
    @Aktor() aktor: AktorMcu,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UbahNoTeleponDto,
  ) {
    this.akses.wajibPeran(aktor, UserRole.HC, UserRole.ADMIN_DEPT);
    const karyawan = await this.service.detailKaryawan(id);
    const lingkup = await this.akses.departemenLingkup(aktor);
    if (this.akses.diLuarLingkup(lingkup, karyawan.departemenId)) {
      throw new NotFoundException('Karyawan tidak ditemukan');
    }
    return this.service.ubahKaryawan(id, { noTelepon: dto.noTelepon });
  }

  /** Admin Utama, Admin HC, dan Admin Dept memperbarui Expired Permit saja. */
  @Patch('karyawan/:id/expired-permit')
  async ubahExpiredPermit(
    @Aktor() aktor: AktorMcu,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UbahExpiredPermitDto,
  ) {
    this.akses.wajibPeran(aktor, UserRole.HC, UserRole.ADMIN_DEPT);
    const karyawan = await this.service.detailKaryawan(id);
    const lingkup = await this.akses.departemenLingkup(aktor);
    if (this.akses.diLuarLingkup(lingkup, karyawan.departemenId)) {
      throw new NotFoundException('Karyawan tidak ditemukan');
    }
    return this.service.ubahExpiredPermit(id, dto.tanggalMcuExpired);
  }

  @Patch('karyawan/:id/status-kerja')
  async ubahStatusKerja(
    @Aktor() aktor: AktorMcu,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UbahStatusKerjaDto,
  ) {
    this.akses.wajibPeran(aktor, UserRole.HC);
    return this.service.ubahStatusKerja(id, dto);
  }

  @Delete('karyawan/:id')
  async hapusKaryawan(
    @Aktor() aktor: AktorMcu,
    @Param('id', ParseIntPipe) id: number,
  ) {
    this.akses.wajibPeran(aktor, UserRole.HC);
    return this.service.hapusKaryawan(id);
  }
}
