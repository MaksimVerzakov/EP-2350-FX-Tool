-- EP-2350 community pack library: initial D1 schema
-- JSON-only presets and 4-preset packs, plus privacy-friendly daily-deduped usage counts.

CREATE TABLE IF NOT EXISTS presets (
  id           TEXT PRIMARY KEY,
  type         TEXT NOT NULL CHECK (type IN ('preset', 'pack')),
  title        TEXT NOT NULL,
  description  TEXT NOT NULL DEFAULT '',
  author_name  TEXT NOT NULL DEFAULT 'Anonymous',
  config_json  TEXT NOT NULL,
  content_hash TEXT NOT NULL UNIQUE,
  effects_json TEXT NOT NULL,
  has_handle   INTEGER NOT NULL DEFAULT 0,
  has_shake    INTEGER NOT NULL DEFAULT 0,
  has_lfo      INTEGER NOT NULL DEFAULT 0,
  use_count    INTEGER NOT NULL DEFAULT 0,
  created_at   INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_presets_uses
  ON presets (use_count DESC, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_presets_created
  ON presets (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_presets_type_uses
  ON presets (type, use_count DESC, created_at DESC);

CREATE TABLE IF NOT EXISTS preset_uses (
  preset_id    TEXT NOT NULL REFERENCES presets(id) ON DELETE CASCADE,
  visitor_hash TEXT NOT NULL,
  day          TEXT NOT NULL,
  PRIMARY KEY (preset_id, visitor_hash, day)
);
