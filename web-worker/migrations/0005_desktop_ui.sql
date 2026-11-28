ALTER TABLE web_quiz_attempts ADD COLUMN detail TEXT;
CREATE TABLE web_quiz_drafts (
  user_id TEXT NOT NULL REFERENCES users(id),
  quiz_id TEXT NOT NULL REFERENCES web_quizzes(id),
  started_at INTEGER NOT NULL,
  payload TEXT NOT NULL,
  PRIMARY KEY (user_id, quiz_id)
);
