ALTER TABLE web_subjects ADD COLUMN name_search TEXT NOT NULL DEFAULT '';
ALTER TABLE web_quizzes ADD COLUMN title_search TEXT NOT NULL DEFAULT '';
CREATE INDEX web_subjects_active ON web_subjects(deleted_at, created_at DESC, id DESC);
CREATE INDEX web_quiz_attempts_user_time ON web_quiz_attempts(user_id, submitted_at DESC, id DESC);
