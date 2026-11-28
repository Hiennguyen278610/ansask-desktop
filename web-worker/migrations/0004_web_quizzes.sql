CREATE TABLE web_quizzes (
  id TEXT PRIMARY KEY NOT NULL,
  subject TEXT NOT NULL,
  title TEXT NOT NULL,
  questions TEXT NOT NULL,
  archived INTEGER NOT NULL DEFAULT 0 CHECK (archived IN (0, 1)),
  created_at INTEGER NOT NULL
);
CREATE INDEX web_quizzes_catalog ON web_quizzes(archived, created_at DESC);

CREATE TABLE web_quiz_attempts (
  id TEXT PRIMARY KEY NOT NULL,
  quiz_id TEXT NOT NULL REFERENCES web_quizzes(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  submission_id TEXT NOT NULL,
  correct INTEGER NOT NULL,
  total INTEGER NOT NULL,
  submitted_at INTEGER NOT NULL,
  UNIQUE (user_id, submission_id)
);
CREATE INDEX web_quiz_attempts_history ON web_quiz_attempts(user_id, submitted_at DESC);
