-- Draft form digital e-ProM (mis. Fatigue Test) termasuk foto
CREATE TABLE "eprom_form_draft" (
    "id" SERIAL NOT NULL,
    "project_id" INTEGER NOT NULL,
    "jenis" TEXT NOT NULL,
    "user_id" INTEGER NOT NULL,
    "form_data" JSONB NOT NULL,
    "foto_paths" JSONB NOT NULL DEFAULT '{}',
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "eprom_form_draft_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "eprom_form_draft_project_id_jenis_user_id_key" ON "eprom_form_draft"("project_id", "jenis", "user_id");
