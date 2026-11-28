ALTER TABLE web_subjects ADD COLUMN owner_id TEXT REFERENCES users(id);
ALTER TABLE web_quizzes ADD COLUMN owner_id TEXT REFERENCES users(id);

UPDATE web_subjects
SET owner_id = (SELECT id FROM users WHERE role = 'admin' ORDER BY active DESC, id LIMIT 1)
WHERE owner_id IS NULL;

UPDATE web_quizzes
SET owner_id = coalesce(
  (SELECT owner_id FROM web_subjects WHERE id = web_quizzes.subject_id),
  (SELECT id FROM users WHERE role = 'admin' ORDER BY active DESC, id LIMIT 1)
)
WHERE owner_id IS NULL;

CREATE INDEX web_subjects_owner_active ON web_subjects(owner_id, deleted_at, created_at DESC, id DESC);
CREATE INDEX web_subjects_owner_trash ON web_subjects(owner_id, deleted_at, id);
CREATE INDEX web_quizzes_owner_subject ON web_quizzes(owner_id, subject_id, deleted_at, created_at DESC, id DESC);
CREATE INDEX web_quizzes_owner_trash ON web_quizzes(owner_id, deleted_at, id);

CREATE TABLE web_shares (
  target_kind TEXT NOT NULL CHECK (target_kind IN ('subject', 'exam')),
  target_id TEXT NOT NULL,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  recipient_key TEXT NOT NULL,
  recipient_id TEXT REFERENCES users(id) ON DELETE CASCADE,
  allow_answers INTEGER NOT NULL DEFAULT 0 CHECK (allow_answers IN (0, 1)),
  created_at INTEGER NOT NULL,
  PRIMARY KEY (target_kind, target_id, recipient_key),
  CHECK ((recipient_key = '*' AND recipient_id IS NULL) OR (recipient_key = recipient_id AND recipient_id IS NOT NULL))
);
CREATE INDEX web_shares_lookup ON web_shares(recipient_key, target_kind, target_id);
CREATE INDEX web_shares_owner ON web_shares(owner_id, target_kind, target_id);

DROP TRIGGER IF EXISTS web_quiz_purge;
DROP TRIGGER IF EXISTS web_subject_purge;

CREATE TRIGGER web_quiz_purge BEFORE DELETE ON web_quizzes BEGIN
  DELETE FROM web_flashcard_checks WHERE quiz_id = OLD.id;
  DELETE FROM web_quiz_drafts WHERE quiz_id = OLD.id;
  DELETE FROM web_quiz_attempts WHERE quiz_id = OLD.id;
  DELETE FROM web_shares WHERE target_kind = 'exam' AND target_id = OLD.id;
END;

CREATE TRIGGER web_subject_purge BEFORE DELETE ON web_subjects BEGIN
  DELETE FROM web_shares WHERE target_kind = 'subject' AND target_id = OLD.id;
  DELETE FROM web_quizzes WHERE subject_id = OLD.id;
END;
