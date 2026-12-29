ALTER TABLE "jadwal_mcu"
ADD COLUMN "nomor_antrian" TEXT,
ADD COLUMN "ikut_antrean_umum" BOOLEAN NOT NULL DEFAULT false;
