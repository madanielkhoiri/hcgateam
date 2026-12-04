-- Perpanjangan waktu kontrak e-ProM (dasar perhitungan denda keterlambatan).
CREATE TABLE "eprom_kontrak_perpanjangan" (
    "id" SERIAL NOT NULL,
    "kontrak_id" INTEGER NOT NULL,
    "urutan" INTEGER NOT NULL,
    "tanggal_selesai_lama" DATE NOT NULL,
    "tanggal_selesai_baru" DATE NOT NULL,
    "keterangan" TEXT,
    "files" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "dibuat_oleh_id" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "eprom_kontrak_perpanjangan_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "eprom_kontrak_perpanjangan_kontrak_id_urutan_key" ON "eprom_kontrak_perpanjangan"("kontrak_id", "urutan");

ALTER TABLE "eprom_kontrak_perpanjangan" ADD CONSTRAINT "eprom_kontrak_perpanjangan_kontrak_id_fkey" FOREIGN KEY ("kontrak_id") REFERENCES "eprom_kontrak"("id") ON DELETE CASCADE ON UPDATE CASCADE;
