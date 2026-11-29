-- Peringatan saat membaca ZIP invoice Billing (Sub Total tidak terbaca, nomor dobel, dll)
ALTER TABLE "tiket_billing" ADD COLUMN "peringatan_baca" TEXT[] DEFAULT ARRAY[]::TEXT[];
