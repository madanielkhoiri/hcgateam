-- WA pengingat puasa H-1 MCU
ALTER TABLE "jadwal_mcu" ADD COLUMN "reminder_puasa_at" TIMESTAMP(3);

-- Log akses file medis MCU
CREATE TABLE "log_akses_file_mcu" (
    "id" SERIAL NOT NULL,
    "user_id" INTEGER NOT NULL,
    "nama_user" TEXT NOT NULL,
    "role_user" TEXT NOT NULL,
    "jenis_file" TEXT NOT NULL,
    "ref_id" INTEGER NOT NULL,
    "karyawan_id" INTEGER,
    "nama_karyawan" TEXT,
    "nik_karyawan" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "log_akses_file_mcu_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "log_akses_file_mcu_created_at_idx" ON "log_akses_file_mcu"("created_at");
CREATE INDEX "log_akses_file_mcu_user_id_idx" ON "log_akses_file_mcu"("user_id");
CREATE INDEX "log_akses_file_mcu_karyawan_id_idx" ON "log_akses_file_mcu"("karyawan_id");
