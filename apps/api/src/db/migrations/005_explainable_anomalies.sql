-- Normalize anomaly identity and preserve evidence as structured JSON.
ALTER TABLE anomalies RENAME COLUMN type TO rule_id;
ALTER TABLE anomalies DROP COLUMN ai_reasoning;
ALTER TABLE anomalies ADD COLUMN evidence_json JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE anomalies ADD COLUMN fingerprint TEXT;

UPDATE anomalies
SET fingerprint = 'legacy:' || id::text
WHERE fingerprint IS NULL;

ALTER TABLE anomalies ALTER COLUMN fingerprint SET NOT NULL;
ALTER TABLE anomalies
  ADD CONSTRAINT uq_anomalies_rule_fingerprint UNIQUE (rule_id, fingerprint);

-- Existing disbursement rows have no verified vote-head attribution.
ALTER TABLE disbursements ADD COLUMN vote_head TEXT;

-- Preserve traceability when a procurement source URL is available.
ALTER TABLE procurement_records ADD COLUMN source_url TEXT;
ALTER TABLE budget_allocations ADD COLUMN source_url TEXT;
ALTER TABLE disbursements ADD COLUMN source_url TEXT;
