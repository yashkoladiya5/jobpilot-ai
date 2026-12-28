-- CreateIndex
-- Hot pipeline filters: the bounded analytics scans and the follow-up/ghosting
-- queries filter job applications by user and status.
CREATE INDEX "job_applications_user_id_status_idx" ON "job_applications"("user_id", "status");

-- Foreign-key cascade support: deleting a job application sets
-- cover_letters.job_id to null, which scans without this index.
CREATE INDEX "cover_letters_job_id_idx" ON "cover_letters"("job_id");

-- Interview sessions load their questions ordered by order_index; the
-- composite index serves that include without a sort step.
CREATE INDEX "interview_questions_session_id_order_index_idx" ON "interview_questions"("session_id", "order_index");