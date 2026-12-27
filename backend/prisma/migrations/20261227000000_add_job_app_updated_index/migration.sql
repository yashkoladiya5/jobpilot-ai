-- CreateIndex
CREATE INDEX "job_applications_user_id_updated_at_idx" ON "job_applications"("user_id", "updated_at");