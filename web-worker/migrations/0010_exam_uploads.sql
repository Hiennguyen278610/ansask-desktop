-- Uploads are private staging data; incomplete uploads never change a live exam.
CREATE TABLE web_exam_uploads (
  id TEXT PRIMARY KEY NOT NULL,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  exam_id TEXT NOT NULL,
  subject_id TEXT NOT NULL REFERENCES web_subjects(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  expected_revision INTEGER,
  expected_updated_at INTEGER,
  expected_title TEXT,
  total INTEGER NOT NULL CHECK (total BETWEEN 1 AND 500),
  received INTEGER NOT NULL DEFAULT 0,
  bytes INTEGER NOT NULL DEFAULT 2,
  expires_at INTEGER NOT NULL,
  result TEXT
);
CREATE INDEX web_exam_uploads_expiry ON web_exam_uploads(expires_at);
CREATE INDEX web_exam_uploads_owner ON web_exam_uploads(owner_id);

CREATE TABLE web_exam_upload_chunks (
  upload_id TEXT NOT NULL REFERENCES web_exam_uploads(id) ON DELETE CASCADE,
  offset INTEGER NOT NULL,
  payload TEXT NOT NULL,
  PRIMARY KEY (upload_id, offset)
);
