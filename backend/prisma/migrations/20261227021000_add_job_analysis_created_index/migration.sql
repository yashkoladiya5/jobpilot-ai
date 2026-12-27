-- CreateIndex
CREATE INDEX "job_analyses_user_id_created_at_idx" ON "job_analyses"("user_id", "created_at");