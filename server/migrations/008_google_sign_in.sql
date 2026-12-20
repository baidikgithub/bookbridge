-- Google sign-in: accounts can be linked to a Google account, and Google-only accounts have no password.
ALTER TABLE users ADD COLUMN IF NOT EXISTS google_sub TEXT UNIQUE;
ALTER TABLE users ALTER COLUMN password_hash DROP NOT NULL;
