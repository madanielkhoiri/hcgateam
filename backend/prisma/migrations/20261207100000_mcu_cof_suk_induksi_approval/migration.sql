-- Rekomendasi FIT: upload COF & SUK opsional oleh Dokter.
ALTER TABLE "rekomendasi_mcu" ADD COLUMN "file_cof" TEXT;
ALTER TABLE "rekomendasi_mcu" ADD COLUMN "file_suk" TEXT;

-- Induksi ulang: Admin Dept mengajukan, SHE menyetujui/menolak jadwal & bukti.
ALTER TYPE "StatusInduksiUlang" ADD VALUE IF NOT EXISTS 'DIAJUKAN' BEFORE 'TERJADWAL';
ALTER TYPE "StatusInduksiUlang" ADD VALUE IF NOT EXISTS 'DITOLAK' BEFORE 'TERJADWAL';
ALTER TYPE "StatusInduksiUlang" ADD VALUE IF NOT EXISTS 'MENUNGGU_VERIFIKASI' BEFORE 'SELESAI';

ALTER TABLE "induksi_ulang" ADD COLUMN "file_lampiran" TEXT;
ALTER TABLE "induksi_ulang" ADD COLUMN "file_bukti" TEXT;
ALTER TABLE "induksi_ulang" ADD COLUMN "bukti_diunggah_at" TIMESTAMP(3);
ALTER TABLE "induksi_ulang" ADD COLUMN "alasan_tolak" TEXT;
ALTER TABLE "induksi_ulang" ADD COLUMN "jadwal_disetujui_at" TIMESTAMP(3);
