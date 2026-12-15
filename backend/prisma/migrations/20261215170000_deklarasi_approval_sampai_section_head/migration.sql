-- Finalisasi status lama setelah persetujuan Section Head.
-- PJO tidak lagi menjadi approval digital; tanda tangannya dilakukan manual.
WITH deklarasi_final AS (
  UPDATE "deklarasi"
  SET
    "status" = 'DISETUJUI',
    "tanggal_disetujui" = COALESCE("tanggal_disetujui", "tanggal_sh", "diperbarui_pada"),
    "diperbarui_pada" = CURRENT_TIMESTAMP
  WHERE "status" IN ('MENUNGGU_PJO', 'MENUNGGU_FA')
    AND ("sh_oleh_id" IS NOT NULL OR "tanggal_sh" IS NOT NULL)
  RETURNING "id_saldo"
)
UPDATE "saldo" AS s
SET
  "status_saldo" = CASE
    WHEN s."sisa_saldo" > 0 THEN 'MENUNGGU_PENGEMBALIAN'::"StatusSaldo"
    WHEN s."sisa_saldo" = 0 THEN 'SELESAI'::"StatusSaldo"
    ELSE 'MELEBIHI_NOMINAL'::"StatusSaldo"
  END,
  "status_bukti_pengembalian" = CASE
    WHEN s."sisa_saldo" > 0 AND s."status_bukti_pengembalian" <> 'DISETUJUI'
      THEN s."status_bukti_pengembalian"
    ELSE 'BELUM_UPLOAD'::"StatusBuktiPengembalian"
  END,
  "alasan_bukti_pengembalian_ditolak" = NULL,
  "tanggal_verifikasi_pengembalian" = NULL,
  "diperbarui_pada" = CURRENT_TIMESTAMP
WHERE s."id" IN (
  SELECT DISTINCT "id_saldo"
  FROM deklarasi_final
  WHERE "id_saldo" IS NOT NULL
);

-- Jika status lama tidak memiliki jejak persetujuan SH, kembalikan ke antrean SH.
UPDATE "deklarasi"
SET
  "status" = 'MENUNGGU_SH',
  "diperbarui_pada" = CURRENT_TIMESTAMP
WHERE "status" IN ('MENUNGGU_PJO', 'MENUNGGU_FA')
  AND "sh_oleh_id" IS NULL
  AND "tanggal_sh" IS NULL;
