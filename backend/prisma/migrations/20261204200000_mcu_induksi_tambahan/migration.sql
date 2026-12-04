-- Induksi ulang tambahan: tanpa rekomendasi FIT pemicu, tidak mengubah masa berlaku MCU.
ALTER TABLE "induksi_ulang" ALTER COLUMN "rekomendasi_pemicu_id" DROP NOT NULL;
ALTER TABLE "induksi_ulang" ADD COLUMN "tambahan" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "induksi_ulang" ADD COLUMN "alasan_tambahan" TEXT;
