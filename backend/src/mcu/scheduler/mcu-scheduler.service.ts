// ==================================================
// FILE: backend/src/mcu/scheduler/mcu-scheduler.service.ts
// FUNGSI: Penjadwal harian otomatis untuk proses MCU Periodik yang
// sebelumnya harus dipicu manual oleh HC — sekarang jalan sendiri tiap
// hari tanpa perlu diklik. Referensi: Bagian 4.1, 4.2, 4.7
// alur-workflow-mcu-periodik-v3.md.
//
// Retensi dokumen (hapus fisik file 6 bulan) sudah DIHAPUS: file hasil
// MCU, Follow Up & rekomendasi disimpan permanen untuk Riwayat MCU.
// ==================================================

import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { UserRole } from '@prisma/client';
import { AktorMcu } from '../common/mcu-aktor';
import { McuJadwalService } from '../jadwal/mcu-jadwal.service';
import { McuKaryawanService } from '../karyawan/mcu-karyawan.service';
import { McuFollowUpService } from '../follow-up/mcu-follow-up.service';
import { McuInduksiService } from '../induksi/mcu-induksi.service';

/** Aktor sistem — dipakai penjadwal cron, bukan akun sungguhan (tidak pernah disimpan sebagai FK). */
const AKTOR_SISTEM: AktorMcu = { id: 0, username: 'sistem-penjadwal', role: UserRole.HC };

@Injectable()
export class McuSchedulerService {
  private readonly logger = new Logger(McuSchedulerService.name);

  constructor(
    private readonly jadwal: McuJadwalService,
    private readonly karyawan: McuKaryawanService,
    private readonly followUp: McuFollowUpService,
    private readonly induksi: McuInduksiService,
  ) {}

  /**
   * Kunci jadwal yang sudah menyentuh H-3 hari, sekaligus kirim WA
   * reminder terakhir ke karyawan bahwa jadwalnya sudah final —
   * tiap hari jam 06:00.
   */
  @Cron('0 6 * * *')
  async kunciJadwalJatuhTempo() {
    try {
      const hasil = await this.jadwal.kunciJadwalJatuhTempo();
      this.logger.log(`Kunci jadwal H-3 hari: ${hasil.terkunci} jadwal dikunci`);
    } catch (error) {
      this.logger.error('Gagal menjalankan kunci jadwal H-3 hari', error as Error);
    }
  }

  /**
   * Reminder H-3 bulan ke Admin Dept (tembusan HC) + WA langsung ke
   * karyawan yang bersangkutan — tiap hari jam 06:05.
   */
  @Cron('5 6 * * *')
  async reminderH3Bulan() {
    try {
      const hasil = await this.karyawan.jalankanReminderJatuhTempo();
      this.logger.log(
        `Reminder H-3 bulan: ${hasil.karyawan} karyawan, ${hasil.dikirim} notifikasi terkirim`,
      );
    } catch (error) {
      this.logger.error('Gagal menjalankan reminder H-3 bulan', error as Error);
    }
  }

  /**
   * Reminder WA susulan yang lebih mendesak untuk karyawan yang MCU-nya
   * tinggal ± 1 bulan lagi expired dan masih belum terjadwal —
   * tiap hari jam 06:15.
   */
  async reminderSisaSatuBulan() {
    try {
      const hasil = await this.karyawan.jalankanReminderSisaSatuBulan();
      this.logger.log(
        `Reminder sisa 1 bulan: ${hasil.karyawan} karyawan, ${hasil.dikirim} WA terkirim`,
      );
    } catch (error) {
      this.logger.error('Gagal menjalankan reminder sisa 1 bulan', error as Error);
    }
  }

  /**
   * WA pengingat puasa 10–12 jam ke karyawan yang MCU-nya besok — tiap
   * hari jam 16:00 (sebelum mulai puasa malam), diulang 19:00 untuk yang
   * gagal terkirim.
   */
  async reminderPuasaH1() {
    try {
      const hasil = await this.jadwal.kirimReminderPuasaH1();
      this.logger.log(`Reminder puasa H-1: ${hasil.jadwal} jadwal, ${hasil.terkirim} WA terkirim`);
    } catch (error) {
      this.logger.error('Gagal menjalankan reminder puasa H-1', error as Error);
    }
  }

  /** Ingatkan PIC Admin Dept sembilan hari sebelum MCU expired agar induksi diajukan. */
  @Cron('0 6 * * *')
  async reminderPengajuanInduksiH9() {
    try {
      const hasil = await this.induksi.ingatkanPengajuanInduksiH9();
      this.logger.log(`Reminder pengajuan induksi H-9: ${hasil.terkirim} notifikasi dikirim`);
    } catch (error) {
      this.logger.error('Gagal menjalankan reminder pengajuan induksi H-9', error as Error);
    }
  }

  /** Reminder Follow Up yang lewat batas waktu tanpa ditutup — tiap hari jam 06:10. */
  @Cron('10 6 * * *')
  async reminderFuTerlambat() {
    try {
      const hasil = await this.followUp.tandaiSeluruhFuTerlambat(AKTOR_SISTEM);
      this.logger.log(`Reminder Follow Up terlambat: ${hasil.diproses} Follow Up diproses`);
    } catch (error) {
      this.logger.error('Gagal menjalankan reminder Follow Up terlambat', error as Error);
    }
  }

  /** Pengingat H-3 jadwal Follow Up kepada karyawan. */
  @Cron('20 6 * * *')
  async reminderFollowUpH3() {
    try {
      const hasil = await this.followUp.kirimReminderH3();
      this.logger.log(`Reminder Follow Up H-3: ${hasil.terkirim} notifikasi diproses`);
    } catch (error) {
      this.logger.error('Gagal menjalankan reminder Follow Up H-3', error as Error);
    }
  }
}

// ==================================================
// SELESAI: backend/src/mcu/scheduler/mcu-scheduler.service.ts
// ==================================================
