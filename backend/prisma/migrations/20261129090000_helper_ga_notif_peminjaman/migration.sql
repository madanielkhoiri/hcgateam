-- Role Helper GA
ALTER TYPE "UserRole" ADD VALUE IF NOT EXISTS 'HELPER_GA';

-- Penanda notifikasi keterlambatan peminjaman alat
ALTER TABLE "tool_loans" ADD COLUMN "overdue_notified_at" TIMESTAMP(3);

-- Pengaturan aplikasi (key-value)
CREATE TABLE "app_settings" (
    "key" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "app_settings_pkey" PRIMARY KEY ("key")
);
