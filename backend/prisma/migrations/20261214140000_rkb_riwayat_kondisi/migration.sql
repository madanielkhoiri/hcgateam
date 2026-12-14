BEGIN;
ALTER TABLE "ga_monitoring_rkb_barang"
  ADD COLUMN "spesifikasi" TEXT,
  ADD COLUMN "riwayat" JSONB NOT NULL DEFAULT '[]';

-- Existing items have no reliable inspection timestamp.
UPDATE "ga_monitoring_rkb_barang"
SET riwayat = jsonb_build_array(jsonb_build_object(
  'tanggal', NULL, 'kondisi', keterangan, 'catatan', alasan_kondisi))
WHERE keterangan IS NOT NULL;

CREATE FUNCTION catat_kondisi_rkb() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.keterangan IS NULL THEN RETURN NEW; END IF;
  ELSIF NEW.keterangan IS NOT DISTINCT FROM OLD.keterangan
    AND NEW.alasan_kondisi IS NOT DISTINCT FROM OLD.alasan_kondisi THEN
    RETURN NEW;
  END IF;
  NEW.riwayat := NEW.riwayat || jsonb_build_array(jsonb_build_object(
    'tanggal', CURRENT_TIMESTAMP, 'kondisi', NEW.keterangan, 'catatan', NEW.alasan_kondisi));
  RETURN NEW;
END;
$$;
CREATE TRIGGER riwayat_kondisi_rkb
BEFORE INSERT OR UPDATE OF keterangan, alasan_kondisi ON ga_monitoring_rkb_barang
FOR EACH ROW EXECUTE FUNCTION catat_kondisi_rkb();
COMMIT;
