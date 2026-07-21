BEGIN;

-- ============================================================
-- Trigger function: auto-set updated_at on UPDATE
-- ============================================================
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- ============================================================
-- 1. anomalies
-- ============================================================
CREATE TABLE anomalies (
  id                SERIAL       PRIMARY KEY,
  type              TEXT         NOT NULL,
  severity          TEXT         NOT NULL
                    CHECK (severity IN ('low', 'medium', 'high', 'critical')),
  ministry_id       INTEGER      NOT NULL REFERENCES ministries(id),
  financial_year_id INTEGER      NOT NULL REFERENCES financial_years(id),
  description       TEXT         NOT NULL,
  sources           TEXT[]       NOT NULL DEFAULT '{}',
  status            TEXT         NOT NULL DEFAULT 'open'
                    CHECK (status IN ('open', 'escalated', 'under_investigation', 'resolved', 'closed')),
  ai_reasoning      TEXT,
  created_at        TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_anomalies_ministry_fy
  ON anomalies (ministry_id, financial_year_id);

CREATE INDEX idx_anomalies_severity_status
  ON anomalies (severity, status);

CREATE TRIGGER trg_anomalies_set_updated_at
  BEFORE UPDATE ON anomalies
  FOR EACH ROW
  EXECUTE FUNCTION set_updated_at();

-- ============================================================
-- 2. escalations
-- ============================================================
CREATE TABLE escalations (
  id            SERIAL       PRIMARY KEY,
  anomaly_id    INTEGER      NOT NULL REFERENCES anomalies(id) ON DELETE RESTRICT,
  target        TEXT         NOT NULL
                CHECK (target IN ('EACC', 'DCI', 'DPP', 'Parliament')),
  notified_at   TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  status        TEXT         NOT NULL DEFAULT 'notified'
                CHECK (status IN ('notified', 'acknowledged', 'under_investigation', 'resolved', 'closed')),
  content_hash  TEXT         NOT NULL,
  updated_at    TIMESTAMPTZ  NOT NULL DEFAULT NOW(),

  UNIQUE (anomaly_id, target)
);

CREATE INDEX idx_escalations_anomaly_id
  ON escalations (anomaly_id);

CREATE TRIGGER trg_escalations_set_updated_at
  BEFORE UPDATE ON escalations
  FOR EACH ROW
  EXECUTE FUNCTION set_updated_at();

-- ============================================================
-- 3. audit_log  (append-only — no UPDATE or DELETE permitted)
-- ============================================================
CREATE TABLE audit_log (
  id            SERIAL       PRIMARY KEY,
  record_id     INTEGER      NOT NULL,
  table_name    TEXT         NOT NULL,
  content_hash  TEXT         NOT NULL,
  created_at    TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_audit_log_table_record
  ON audit_log (table_name, record_id);

-- Prevent any UPDATE on audit_log
CREATE RULE audit_log_no_update AS
  ON UPDATE TO audit_log
  DO INSTEAD (
    SELECT (1 / 0)
  );

-- Prevent any DELETE on audit_log
CREATE RULE audit_log_no_delete AS
  ON DELETE TO audit_log
  DO INSTEAD (
    SELECT (1 / 0)
  );

COMMIT;
