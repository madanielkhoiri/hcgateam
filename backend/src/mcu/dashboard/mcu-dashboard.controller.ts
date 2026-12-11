// ==================================================
// FILE: backend/src/mcu/dashboard/mcu-dashboard.controller.ts
// FUNGSI: Endpoint ringkasan, durasi proses, dan history MCU
// ==================================================

import {
  BadRequestException,
  Controller,
  ForbiddenException,
  Get,
  Param,
  ParseIntPipe,
  Query,
  UseGuards,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import { TolakAkunKlinikGuard } from '../common/tolak-akun-klinik.guard';
import { RequireAccessKey } from '../../auth/require-access-key.decorator';
import { McuAksesService } from '../common/mcu-akses.service';
import { Aktor } from '../common/mcu-aktor';
import type { AktorMcu } from '../common/mcu-aktor';
import { McuLogAksesService } from '../common/mcu-log-akses.service';
import { McuDashboardService } from './mcu-dashboard.service';

/** Ringkasan/tren/history lintas karyawan — bukan konsumsi Karyawan/SHE/Klinik. */
const ROLE_DASHBOARD: UserRole[] = [UserRole.ADMIN, UserRole.SUPER_ADMIN];

@Controller('mcu')
@UseGuards(JwtAuthGuard, TolakAkunKlinikGuard)
@RequireAccessKey('HC_MCU')
export class McuDashboardController {
  constructor(
    private readonly service: McuDashboardService,
    private readonly akses: McuAksesService,
    private readonly logAkses: McuLogAksesService,
  ) {}

  private wajibAdminDashboard(aktor: AktorMcu): void {
    if (!ROLE_DASHBOARD.includes(aktor.role)) {
      throw new ForbiddenException(
        'Dashboard MCU hanya dapat diakses oleh Admin Utama dan Admin HC',
      );
    }
  }

  @Get('ringkasan')
  ringkasan(@Aktor() aktor: AktorMcu) {
    this.wajibAdminDashboard(aktor);
    return this.service.ringkasan();
  }

  @Get('dashboard/tren')
  trenDanStatus(@Aktor() aktor: AktorMcu) {
    this.wajibAdminDashboard(aktor);
    return this.service.trenDanStatus();
  }

  @Get('durasi-proses')
  durasiProses(@Aktor() aktor: AktorMcu) {
    this.wajibAdminDashboard(aktor);
    return this.service.durasiProses();
  }

  /** Rekap penyakit penyebab Follow Up: data medis, hanya HC & Dokter (bukan Admin Dept). */
  @Get('dashboard/penyakit')
  penyakitTerbanyak(
    @Aktor() aktor: AktorMcu,
    @Query('periode') periode?: string,
    @Query('tahun') tahun?: string,
    @Query('bulan') bulan?: string,
  ) {
    this.wajibAdminDashboard(aktor);

    const periodeValid = (periode ?? 'TAHUN').toUpperCase();

    if (periodeValid !== 'TAHUN' && periodeValid !== 'BULAN') {
      throw new BadRequestException('Periode harus TAHUN atau BULAN');
    }

    const sekarang = new Date();
    const tahunAngka = tahun ? Number(tahun) : sekarang.getUTCFullYear();
    const bulanAngka = bulan ? Number(bulan) : sekarang.getUTCMonth() + 1;

    if (!Number.isInteger(tahunAngka) || tahunAngka < 2000 || tahunAngka > 2100) {
      throw new BadRequestException('Tahun tidak valid');
    }

    if (
      periodeValid === 'BULAN' &&
      (!Number.isInteger(bulanAngka) || bulanAngka < 1 || bulanAngka > 12)
    ) {
      throw new BadRequestException('Bulan tidak valid');
    }

    return this.service.penyakitTerbanyak(periodeValid, tahunAngka, bulanAngka);
  }

  /** Proses yang macet melewati batas hari — untuk HC (Admin ikut sebagai HC). */
  @Get('pantauan/proses-macet')
  prosesMacet(@Aktor() aktor: AktorMcu) {
    this.akses.wajibPeran(aktor, UserRole.HC);
    return this.service.prosesMacet();
  }

  /**
   * Lead time MCU terhadap expired per bulan — untuk HC (Admin ikut sebagai HC).
   * `dari` & `sampai` format YYYY-MM; default 5 bulan lalu s/d 2 bulan ke depan.
   */
  @Get('pantauan/lead-time')
  leadTime(@Aktor() aktor: AktorMcu, @Query('dari') dari?: string, @Query('sampai') sampai?: string) {
    this.akses.wajibPeran(aktor, UserRole.HC);
    const bulan = (nilai: string | undefined, geser: number) => {
      const cocok = /^(\d{4})-(\d{2})$/.exec(nilai ?? '');
      if (cocok) return { tahun: Number(cocok[1]), bulan: Number(cocok[2]) - 1 };
      const kini = new Date();
      const indeks = kini.getFullYear() * 12 + kini.getMonth() + geser;
      return { tahun: Math.floor(indeks / 12), bulan: indeks % 12 };
    };
    const awal = bulan(dari, -5);
    const akhir = bulan(sampai, 2);
    let tanggalDari = new Date(Date.UTC(awal.tahun, awal.bulan, 1));
    let tanggalSampai = new Date(Date.UTC(akhir.tahun, akhir.bulan + 1, 0));
    if (tanggalDari > tanggalSampai) {
      [tanggalDari, tanggalSampai] = [
        new Date(Date.UTC(akhir.tahun, akhir.bulan, 1)),
        new Date(Date.UTC(awal.tahun, awal.bulan + 1, 0)),
      ];
    }
    // Batasi 24 bulan agar grafik tetap terbaca.
    const batas = new Date(Date.UTC(tanggalSampai.getUTCFullYear(), tanggalSampai.getUTCMonth() - 23, 1));
    if (tanggalDari < batas) tanggalDari = batas;
    return this.service.leadTimeMcu(tanggalDari, tanggalSampai);
  }

  /** Kepatuhan MCU per departemen — untuk HC (Admin ikut sebagai HC). */
  @Get('pantauan/kepatuhan')
  kepatuhan(@Aktor() aktor: AktorMcu) {
    this.akses.wajibPeran(aktor, UserRole.HC);
    return this.service.kepatuhanDepartemen();
  }

  /**
   * Karyawan "Tidak Boleh Bekerja" (MCU expired / masih FU belum FIT).
   * HC & SHE lihat semua departemen; Admin Dept hanya departemennya.
   */
  @Get('tidak-boleh-bekerja')
  async tidakBolehBekerja(@Aktor() aktor: AktorMcu) {
    this.akses.wajibPeran(aktor, UserRole.HC, UserRole.SHE, UserRole.ADMIN_DEPT);

    if (this.akses.punyaPeran(aktor, UserRole.HC) || this.akses.punyaPeran(aktor, UserRole.SHE)) {
      return this.service.tidakBolehBekerja();
    }

    const departemen = await this.akses.departemenDariAkun(aktor);
    return this.service.tidakBolehBekerja(departemen.map((item) => item.id));
  }

  /** Log siapa membuka file medis — hanya HC, Admin, dan Dokter. */
  @Get('log-akses-file')
  logAksesFile(
    @Aktor() aktor: AktorMcu,
    @Query('cari') cari?: string,
    @Query('jenisFile') jenisFile?: string,
    @Query('dari') dari?: string,
    @Query('sampai') sampai?: string,
  ) {
    return this.logAkses.daftar(aktor, { cari, jenisFile, dari, sampai });
  }

  @Get('history/:karyawanId')
  historyKaryawan(
    @Aktor() aktor: AktorMcu,
    @Param('karyawanId', ParseIntPipe) karyawanId: number,
  ) {
    // History per karyawan: menu untuk HC (selain Admin Utama); durasi lintas
    // karyawan tetap khusus Admin.
    if (!ROLE_DASHBOARD.includes(aktor.role) && !this.akses.punyaPeran(aktor, UserRole.HC)) {
      throw new ForbiddenException('History MCU hanya dapat diakses oleh Admin Utama dan HC');
    }
    return this.service.historyKaryawan(
      karyawanId,
      true,
    );
  }
}
