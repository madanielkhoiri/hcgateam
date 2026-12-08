-- Approval PJO (Project Manager) Deklarasi Dinas: ... -> Section Head -> PJO -> FA.
ALTER TYPE "StatusDeklarasi" ADD VALUE IF NOT EXISTS 'MENUNGGU_PJO';

ALTER TABLE "deklarasi"
  ADD COLUMN IF NOT EXISTS "pjo_oleh_id" INTEGER,
  ADD COLUMN IF NOT EXISTS "pjo_nama" VARCHAR(120),
  ADD COLUMN IF NOT EXISTS "pjo_jabatan" VARCHAR(150),
  ADD COLUMN IF NOT EXISTS "tanggal_pjo" TIMESTAMP(3);
