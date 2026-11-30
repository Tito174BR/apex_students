-- A URL can publish multiple researched versions over time. A changed payload
-- must receive a new REVIEW source instead of inheriting an older approval.
ALTER TABLE content.sources DROP CONSTRAINT IF EXISTS sources_url_key;

CREATE UNIQUE INDEX sources_url_checksum_uq
  ON content.sources (url, checksum)
  WHERE checksum IS NOT NULL;
