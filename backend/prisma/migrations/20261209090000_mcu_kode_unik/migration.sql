-- Kode unik MCU per tahun: NRP-YY (mis. 30000020-26). Bila satu karyawan
-- punya lebih dari satu MCU di tahun yang sama, berikutnya diberi akhiran
-- -2, -3, dst. Jadwal yang dibatalkan tidak diberi kode.
ALTER TABLE "jadwal_mcu" ADD COLUMN "kode_mcu" TEXT;

WITH urut AS (
  SELECT j.id,
         btrim(k.nik) || '-' || to_char(j.tanggal_mcu, 'YY') AS dasar,
         row_number() OVER (
           PARTITION BY btrim(k.nik), extract(year FROM j.tanggal_mcu)
           ORDER BY j.tanggal_mcu, j.id
         ) AS n
  FROM "jadwal_mcu" j
  JOIN "karyawan" k ON k.id = j.karyawan_id
  WHERE j.status_pendaftaran <> 'DIBATALKAN'
)
UPDATE "jadwal_mcu" j
SET kode_mcu = CASE WHEN u.n = 1 THEN u.dasar ELSE u.dasar || '-' || u.n END
FROM urut u
WHERE u.id = j.id;

CREATE UNIQUE INDEX "jadwal_mcu_kode_mcu_key" ON "jadwal_mcu"("kode_mcu");
