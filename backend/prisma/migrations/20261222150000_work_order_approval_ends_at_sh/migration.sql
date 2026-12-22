-- Alur approval Work Order sekarang berakhir setelah approval Section Head.
-- Record lama yang sudah lolos GL dan SH tidak perlu menunggu PJO lagi.
UPDATE "work_orders"
SET "status_approval" = 'DISETUJUI'
WHERE "status_approval" = 'MENUNGGU_PJO';
