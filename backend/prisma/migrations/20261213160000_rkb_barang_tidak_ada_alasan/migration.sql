ALTER TYPE "KeteranganRkb" ADD VALUE IF NOT EXISTS 'BARANG_TIDAK_ADA';
ALTER TABLE "ga_monitoring_rkb_barang" ADD COLUMN "alasan_kondisi" TEXT;
