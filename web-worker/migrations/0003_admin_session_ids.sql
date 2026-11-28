ALTER TABLE auth_sessions ADD COLUMN management_id TEXT;
UPDATE auth_sessions SET management_id = lower(hex(randomblob(16))) WHERE management_id IS NULL;
CREATE UNIQUE INDEX auth_sessions_management_id ON auth_sessions(management_id);
