ALTER TABLE users ADD COLUMN email TEXT;
CREATE UNIQUE INDEX users_email ON users(email) WHERE email IS NOT NULL;

ALTER TABLE auth_sessions ADD COLUMN hard_expires_at INTEGER NOT NULL DEFAULT 0;
DELETE FROM auth_sessions;

CREATE TABLE auth_attempts (
  id INTEGER PRIMARY KEY,
  bucket TEXT NOT NULL,
  attempted_at INTEGER NOT NULL
);
CREATE INDEX auth_attempts_bucket_time ON auth_attempts(bucket, attempted_at);
CREATE INDEX auth_attempts_time ON auth_attempts(attempted_at);

CREATE TABLE password_resets (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  challenge TEXT NOT NULL,
  digest TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  session_version INTEGER NOT NULL
);
CREATE INDEX password_resets_expiry ON password_resets(expires_at);
