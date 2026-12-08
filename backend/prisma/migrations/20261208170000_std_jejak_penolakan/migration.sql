-- Surat Tugas Dinas: catat siapa & kapan surat ditolak (untuk menu Riwayat Approval).
ALTER TABLE "surat_tugas_dinas" ADD COLUMN "ditolak_oleh_id" INTEGER;
ALTER TABLE "surat_tugas_dinas" ADD COLUMN "ditolak_pada" TIMESTAMP(3);

ALTER TABLE "surat_tugas_dinas" ADD CONSTRAINT "surat_tugas_dinas_ditolak_oleh_id_fkey" FOREIGN KEY ("ditolak_oleh_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
