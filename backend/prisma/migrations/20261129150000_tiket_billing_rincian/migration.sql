ALTER TABLE "tiket_billing" ADD COLUMN "rincian_invoice" JSONB NOT NULL DEFAULT '[]',
ADD COLUMN "jumlah_file" INTEGER;
