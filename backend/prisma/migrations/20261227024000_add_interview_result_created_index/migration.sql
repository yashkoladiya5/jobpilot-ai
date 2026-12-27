-- CreateIndex
CREATE INDEX "interview_results_session_id_created_at_idx" ON "interview_results"("session_id", "created_at");