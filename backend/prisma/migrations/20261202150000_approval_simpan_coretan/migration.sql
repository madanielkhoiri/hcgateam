-- Simpan coretan & teks approval agar bisa dimuat ulang saat edit tanda tangan
ALTER TABLE "eprom_engineer_document_approvals" ADD COLUMN "annotations" JSONB;
ALTER TABLE "eprom_engineer_document_approvals" ADD COLUMN "text_annotations" JSONB;
