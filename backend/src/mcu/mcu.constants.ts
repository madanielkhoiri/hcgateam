// ==================================================
// FILE: backend/src/mcu/mcu.constants.ts
// FUNGSI: Aturan tetap alur MCU Periodik
// Referensi: alur-workflow-mcu-periodik-v3.md
// ==================================================

/** Reminder MCU periodik dipicu H-3 bulan sebelum MCU terakhir expired. */
export const BULAN_REMINDER_SEBELUM_EXPIRED = 3;

/**
 * Reminder WA susulan (lebih mendesak) kalau karyawan masih belum
 * terjadwal padahal MCU-nya tinggal 1 bulan lagi expired.
 */
export const BULAN_REMINDER_KEDUA_SEBELUM_EXPIRED = 1;

/** Pendaftaran final terkunci 3 hari sebelum pelaksanaan MCU. */
export const HARI_LOCK_PENDAFTARAN = 3;

/**
 * Batas paling lambat mendaftarkan jadwal MCU: H-1 (paling cepat besok).
 * Jadwal yang didaftarkan di dalam masa H-3 langsung berstatus terkunci.
 */
export const HARI_MIN_PENDAFTARAN = 1;

/** FU wajib close maksimal 2 bulan setelah MCU ulang. */
export const BULAN_MAKS_SIKLUS_FU = 2;

/** Retensi dokumen medis 6 bulan dihitung dari tanggal file diupload. */
export const BULAN_RETENSI_DOKUMEN = 6;

/**
 * Batas hari sebelum sebuah proses dianggap MACET dan ditandai merah di
 * dashboard HC (peringatan saja, tanpa WA).
 */
export const BATAS_MACET_HARI = {
  /** Hasil MCU / hasil FU diupload tapi belum direview Dokter. */
  reviewDokter: 3,
  /** Rekomendasi keluar tapi belum diteruskan Admin Dept ke karyawan. */
  teruskanRekomendasi: 2,
  /** Induksi ulang didaftarkan tapi belum dijadwalkan SHE. */
  jadwalInduksi: 3,
  /** Tanggal MCU sudah lewat tapi hasil belum diupload HC/Klinik. */
  uploadHasil: 7,
} as const;

/** Masa berlaku hasil MCU yang sudah FIT. */
export const BULAN_MASA_BERLAKU_MCU = 12;
