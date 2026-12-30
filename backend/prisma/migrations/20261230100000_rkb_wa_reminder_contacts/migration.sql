CREATE TABLE "ga_monitoring_rkb_reminder_contact" (
    "id" SERIAL NOT NULL,
    "owner_id" INTEGER NOT NULL,
    "account_id" INTEGER,
    "nama" TEXT NOT NULL,
    "nomor_wa" TEXT NOT NULL,
    "gender" "GenderKaryawan",
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ga_monitoring_rkb_reminder_contact_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ga_monitoring_rkb_reminder_contact_owner_id_nomor_wa_key"
ON "ga_monitoring_rkb_reminder_contact"("owner_id", "nomor_wa");

CREATE INDEX "ga_monitoring_rkb_reminder_contact_owner_id_nama_idx"
ON "ga_monitoring_rkb_reminder_contact"("owner_id", "nama");

ALTER TABLE "ga_monitoring_rkb_reminder_contact"
ADD CONSTRAINT "ga_monitoring_rkb_reminder_contact_owner_id_fkey"
FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
