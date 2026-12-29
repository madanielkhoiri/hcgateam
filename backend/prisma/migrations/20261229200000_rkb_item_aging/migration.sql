ALTER TABLE "ga_monitoring_rkb_barang"
ADD COLUMN "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN "closed_at" TIMESTAMP(3);

UPDATE "ga_monitoring_rkb_barang" AS barang
SET "created_at" = rkb."tanggal"::timestamp,
    "closed_at" = CASE WHEN barang."status" = 'CLOSE' THEN rkb."updated_at" ELSE NULL END
FROM "ga_monitoring_rkb" AS rkb
WHERE barang."rkb_id" = rkb."id";
