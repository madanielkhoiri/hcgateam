-- PDF rekomendasi Dokter tanpa batas jumlah & klinik Follow Up manual
ALTER TABLE "rekomendasi_mcu" ADD COLUMN "file_pdf_tambahan" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "follow_up" ADD COLUMN "nama_klinik_manual" TEXT;
