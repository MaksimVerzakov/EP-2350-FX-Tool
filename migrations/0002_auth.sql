-- EP-2350 community pack library: passwordless email OTP authentication schema
-- Adds users, single-use OTP challenges, opaque session tokens, and nullable pack ownership.

CREATE TABLE IF NOT EXISTS users (
  id            TEXT PRIMARY KEY,
  email         TEXT NOT NULL UNIQUE,
  display_name  TEXT NOT NULL DEFAULT '',
  created_at    INTEGER NOT NULL,
  last_login_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS auth_otps (
  id              TEXT PRIMARY KEY,
  email           TEXT NOT NULL,
  code_hash       TEXT NOT NULL,
  attempts        INTEGER NOT NULL DEFAULT 0,
  expires_at      INTEGER NOT NULL,
  consumed_at     INTEGER,
  created_at      INTEGER NOT NULL,
  request_ip_hash TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_auth_otps_email_created
  ON auth_otps (email, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_auth_otps_ip_created
  ON auth_otps (request_ip_hash, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_auth_otps_expires
  ON auth_otps (expires_at);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash   TEXT PRIMARY KEY,
  user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at   INTEGER NOT NULL,
  expires_at   INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sessions_user
  ON sessions (user_id);

CREATE INDEX IF NOT EXISTS idx_sessions_expires
  ON sessions (expires_at);

-- Link newly submitted packs to the authenticated user (existing packs remain NULL).
ALTER TABLE presets ADD COLUMN user_id TEXT REFERENCES users(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_presets_user
  ON presets (user_id, created_at DESC);
