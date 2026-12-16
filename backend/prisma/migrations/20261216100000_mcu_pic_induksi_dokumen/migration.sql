ALTER TABLE "induksi_ulang"
  ADD COLUMN "file_lampiran_tambahan" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN "file_bukti_tambahan" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

CREATE TABLE "mcu_dokumen_karyawan" (
  "id" SERIAL NOT NULL,
  "karyawan_id" INTEGER NOT NULL,
  "jenis" VARCHAR(30) NOT NULL DEFAULT 'SIM',
  "path" TEXT NOT NULL,
  "nama_file_asli" TEXT,
  "diunggah_oleh_id" INTEGER NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "mcu_dokumen_karyawan_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "mcu_dokumen_karyawan_karyawan_id_fkey" FOREIGN KEY ("karyawan_id") REFERENCES "karyawan"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "mcu_dokumen_karyawan_karyawan_id_jenis_created_at_idx" ON "mcu_dokumen_karyawan"("karyawan_id", "jenis", "created_at");
ALTER TABLE "rekomendasi_mcu"
  ADD COLUMN "file_cof_tambahan" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN "file_suk_tambahan" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];