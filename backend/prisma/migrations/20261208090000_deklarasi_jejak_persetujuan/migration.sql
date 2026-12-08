-- Jejak persetujuan Deklarasi Dinas untuk cap "APPROVED" di PDF.
ALTER TABLE "deklarasi"
  ADD COLUMN IF NOT EXISTS "tanggal_diajukan" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "diverifikasi_oleh_id" INTEGER,
  ADD COLUMN IF NOT EXISTS "diverifikasi_nama" VARCHAR(120),
  ADD COLUMN IF NOT EXISTS "diverifikasi_jabatan" VARCHAR(150),
  ADD COLUMN IF NOT EXISTS "diverifikasi_peran" VARCHAR(40),
  ADD COLUMN IF NOT EXISTS "tanggal_diverifikasi" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "disetujui_oleh_id" INTEGER,
  ADD COLUMN IF NOT EXISTS "disetujui_nama" VARCHAR(120),
  ADD COLUMN IF NOT EXISTS "disetujui_jabatan" VARCHAR(150);
