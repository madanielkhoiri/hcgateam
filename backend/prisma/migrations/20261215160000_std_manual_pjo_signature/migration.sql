-- STD lama yang menunggu persetujuan PJO sudah memiliki persetujuan SH.
-- Finalkan statusnya dan kosongkan PDF agar dibuat ulang dengan ruang tanda tangan manual PJO.
UPDATE "surat_tugas_dinas"
SET
  "status" = 'DISETUJUI',
  "file_pdf" = NULL,
  "updated_at" = CURRENT_TIMESTAMP
WHERE "status" = 'MENUNGGU_PJO';
