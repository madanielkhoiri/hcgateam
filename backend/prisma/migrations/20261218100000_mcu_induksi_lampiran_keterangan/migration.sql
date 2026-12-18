ALTER TABLE "induksi_ulang"
  ADD COLUMN "file_lampiran_keterangan" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
