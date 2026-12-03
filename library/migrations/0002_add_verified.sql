-- Add verification flag so the website displays all community packs while
-- AI/MCP search only returns reviewed/approved packs.

ALTER TABLE presets ADD COLUMN verified INTEGER NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_presets_verified_uses
  ON presets (verified, use_count DESC, created_at DESC);

-- Mark the 3 official Teenage Engineering packs as verified.
UPDATE presets
SET verified = 1
WHERE id IN ('te-dub-pack', 'te-broken-radio', 'te-mysterious');
