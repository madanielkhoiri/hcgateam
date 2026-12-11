-- Lead time MCU: tanggal expired MCU karyawan yang berlaku saat jadwal dibuat
-- (dibandingkan dengan tanggal MCU di Monitoring: biru <= H-7, kuning H-7..H, merah >= H+1).
ALTER TABLE "jadwal_mcu" ADD COLUMN "tanggal_expired_acuan" DATE;

-- Isi data lama:
-- 1) Masa berlaku karyawan belum diperbarui oleh MCU ini (MCU terakhir lebih lama
--    dari jadwal ini) -> expired karyawan saat ini adalah acuannya.
UPDATE "jadwal_mcu" j
SET "tanggal_expired_acuan" = k."tanggal_mcu_expired"
FROM "karyawan" k
WHERE k."id" = j."karyawan_id"
  AND (k."tanggal_mcu_terakhir" IS NULL OR k."tanggal_mcu_terakhir" < j."tanggal_mcu");

-- 2) Sisanya: expired = MCU selesai sebelumnya + 12 bulan (aturan masa berlaku MCU).
UPDATE "jadwal_mcu" j
SET "tanggal_expired_acuan" = (
  SELECT (p."tanggal_mcu" + INTERVAL '12 months')::date
  FROM "jadwal_mcu" p
  WHERE p."karyawan_id" = j."karyawan_id"
    AND p."status_pendaftaran" = 'SELESAI'
    AND p."tanggal_mcu" < j."tanggal_mcu"
  ORDER BY p."tanggal_mcu" DESC
  LIMIT 1
)
WHERE j."tanggal_expired_acuan" IS NULL;
