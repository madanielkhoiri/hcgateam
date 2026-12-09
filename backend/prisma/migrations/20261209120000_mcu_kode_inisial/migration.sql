-- Kode MCU ditambah inisial nama di depan: INISIAL-NRP-YY
-- (mis. MMK-260207-27). Inisial = huruf depan tiap kata nama, maks 3.
-- Semua jadwal yang belum dibatalkan (termasuk yang sudah selesai)
-- dihitung ulang; MCU kedua dst di tahun yang sama diberi akhiran -2, -3.
WITH inisial AS (
  SELECT k.id AS karyawan_id,
         COALESCE(NULLIF((
           SELECT string_agg(left(w.kata, 1), '' ORDER BY w.urut)
           FROM (
             SELECT kata, urut
             FROM regexp_split_to_table(upper(k.nama), '[^A-Z]+') WITH ORDINALITY AS t(kata, urut)
             WHERE kata <> ''
             ORDER BY urut
             LIMIT 3
           ) w
         ), ''), 'X') AS huruf
  FROM "karyawan" k
),
urut AS (
  SELECT j.id,
         i.huruf || '-' || btrim(k.nik) || '-' || to_char(j.tanggal_mcu, 'YY') AS dasar,
         row_number() OVER (
           PARTITION BY btrim(k.nik), extract(year FROM j.tanggal_mcu)
           ORDER BY j.tanggal_mcu, j.id
         ) AS n
  FROM "jadwal_mcu" j
  JOIN "karyawan" k ON k.id = j.karyawan_id
  JOIN inisial i ON i.karyawan_id = k.id
  WHERE j.status_pendaftaran <> 'DIBATALKAN'
)
UPDATE "jadwal_mcu" j
SET kode_mcu = CASE WHEN u.n = 1 THEN u.dasar ELSE u.dasar || '-' || u.n END
FROM urut u
WHERE u.id = j.id;
