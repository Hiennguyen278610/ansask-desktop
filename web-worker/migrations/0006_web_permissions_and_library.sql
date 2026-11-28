ALTER TABLE users ADD COLUMN permissions INTEGER NOT NULL DEFAULT 0;

CREATE TABLE web_subjects (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  icon TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  deleted_at INTEGER
);
INSERT INTO web_subjects (id, name, icon, created_at)
SELECT hex(subject), subject, 'acorn_seed.svg', min(created_at) * 1000 FROM web_quizzes GROUP BY subject;
CREATE INDEX web_subjects_trash ON web_subjects(deleted_at, id);

ALTER TABLE web_quizzes ADD COLUMN subject_id TEXT REFERENCES web_subjects(id);
ALTER TABLE web_quizzes ADD COLUMN updated_at INTEGER NOT NULL DEFAULT 0;
ALTER TABLE web_quizzes ADD COLUMN deleted_at INTEGER;
ALTER TABLE web_quizzes ADD COLUMN revision INTEGER NOT NULL DEFAULT 0;
UPDATE web_quizzes SET subject_id = hex(subject), updated_at = created_at * 1000,
  deleted_at = CASE WHEN archived = 1 THEN created_at * 1000 ELSE NULL END;
CREATE INDEX web_quizzes_subject ON web_quizzes(subject_id, deleted_at, created_at, id);
CREATE INDEX web_quizzes_trash ON web_quizzes(deleted_at, id);

ALTER TABLE web_quiz_attempts ADD COLUMN mode TEXT NOT NULL DEFAULT 'quiz';
CREATE TABLE web_flashcard_checks (
  user_id TEXT NOT NULL REFERENCES users(id),
  quiz_id TEXT NOT NULL REFERENCES web_quizzes(id),
  started_at INTEGER NOT NULL,
  question_id TEXT NOT NULL,
  correct INTEGER NOT NULL,
  checked_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, quiz_id, started_at, question_id)
);
CREATE INDEX web_flashcard_checks_quiz ON web_flashcard_checks(quiz_id);
CREATE INDEX web_flashcard_checks_age ON web_flashcard_checks(checked_at);
CREATE INDEX web_quiz_attempts_quiz ON web_quiz_attempts(quiz_id);
CREATE INDEX web_quiz_drafts_quiz ON web_quiz_drafts(quiz_id);

CREATE TRIGGER web_quiz_purge BEFORE DELETE ON web_quizzes BEGIN
  DELETE FROM web_flashcard_checks WHERE quiz_id = OLD.id;
  DELETE FROM web_quiz_drafts WHERE quiz_id = OLD.id;
  DELETE FROM web_quiz_attempts WHERE quiz_id = OLD.id;
END;
CREATE TRIGGER web_subject_purge BEFORE DELETE ON web_subjects BEGIN
  DELETE FROM web_quizzes WHERE subject_id = OLD.id;
END;
