BEGIN;

-- KPFAS Migration 001: Initial Schema / Date: 2026-07-21

-- ministries
CREATE TABLE ministries (
    id                  SERIAL PRIMARY KEY,
    name                TEXT NOT NULL UNIQUE,
    code                TEXT NOT NULL UNIQUE,
    type                TEXT NOT NULL CHECK (type IN ('national', 'county')),
    parent_ministry_id  INTEGER REFERENCES ministries(id) ON DELETE SET NULL,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- financial_years
CREATE TABLE financial_years (
    id          SERIAL PRIMARY KEY,
    label       TEXT NOT NULL UNIQUE CHECK (label ~ '^\d{4}/\d{4}$'),
    start_date  DATE NOT NULL,
    end_date    DATE NOT NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_financial_years_date_order CHECK (end_date > start_date)
);

-- budget_allocations
CREATE TABLE budget_allocations (
    id                  SERIAL PRIMARY KEY,
    ministry_id         INTEGER NOT NULL REFERENCES ministries(id)      ON DELETE RESTRICT,
    financial_year_id   INTEGER NOT NULL REFERENCES financial_years(id) ON DELETE RESTRICT,
    vote_head           TEXT NOT NULL,
    allocated_amount    BIGINT NOT NULL CHECK (allocated_amount >= 0),
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_budget_allocations_ministry_year_vote
        UNIQUE (ministry_id, financial_year_id, vote_head)
);

-- disbursements
CREATE TABLE disbursements (
    id                  SERIAL PRIMARY KEY,
    ministry_id         INTEGER NOT NULL REFERENCES ministries(id)      ON DELETE RESTRICT,
    financial_year_id   INTEGER NOT NULL REFERENCES financial_years(id) ON DELETE RESTRICT,
    quarter             TEXT NOT NULL CHECK (quarter IN ('Q1', 'Q2', 'Q3', 'Q4')),
    amount_disbursed    BIGINT NOT NULL CHECK (amount_disbursed >= 0),
    cob_approved        BOOLEAN NOT NULL DEFAULT FALSE,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_disbursements_ministry_year_quarter
        UNIQUE (ministry_id, financial_year_id, quarter)
);

-- audit_reports
CREATE TABLE audit_reports (
    id SERIAL PRIMARY KEY,
    ministry_id INTEGER REFERENCES ministries(id) ON DELETE RESTRICT,
    financial_year_id INTEGER NOT NULL REFERENCES financial_years(id) ON DELETE RESTRICT,
    source_url TEXT NOT NULL UNIQUE,
    raw_pdf_path TEXT NOT NULL,
    title TEXT,
    entity_type TEXT,
    entity_label TEXT,
    content_hash TEXT,
    raw_parsed_json JSONB,
    parsed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- audit_findings
CREATE TABLE audit_findings (
    id SERIAL PRIMARY KEY,
    audit_report_id INTEGER NOT NULL REFERENCES audit_reports(id) ON DELETE CASCADE,
    finding_type TEXT NOT NULL,
    amount BIGINT,
    description TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'unresolved' CHECK (status IN ('resolved', 'unresolved')),
    repeat_flag BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- procurement_records
CREATE TABLE procurement_records (
    id SERIAL PRIMARY KEY,
    ppra_reference TEXT NOT NULL UNIQUE,
    ministry_id INTEGER NOT NULL REFERENCES ministries(id) ON DELETE RESTRICT,
    supplier_name TEXT NOT NULL,
    contract_value BIGINT NOT NULL CHECK (contract_value > 0),
    award_date DATE NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- anomalies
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

-- escalations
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

-- audit_log
CREATE TABLE audit_log (
  id            SERIAL       PRIMARY KEY,
  record_id     INTEGER      NOT NULL,
  table_name    TEXT         NOT NULL,
  content_hash  TEXT         NOT NULL,
  created_at    TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE INDEX idx_ministries_type ON ministries (type);
CREATE INDEX idx_ministries_parent_ministry ON ministries (parent_ministry_id);

CREATE INDEX idx_budget_allocations_ministry_year ON budget_allocations (ministry_id, financial_year_id);

CREATE INDEX idx_disbursements_ministry_year ON disbursements (ministry_id, financial_year_id);

CREATE INDEX idx_audit_reports_ministry_year ON audit_reports(ministry_id, financial_year_id);

CREATE INDEX idx_audit_findings_report_id ON audit_findings(audit_report_id);
CREATE INDEX idx_audit_findings_status_repeat ON audit_findings(status, repeat_flag);

CREATE INDEX idx_procurement_records_ministry_date ON procurement_records(ministry_id, award_date);
CREATE INDEX idx_procurement_records_supplier ON procurement_records(supplier_name);

CREATE INDEX idx_anomalies_ministry_fy ON anomalies (ministry_id, financial_year_id);
CREATE INDEX idx_anomalies_severity_status ON anomalies (severity, status);

CREATE TRIGGER trg_anomalies_set_updated_at
  BEFORE UPDATE ON anomalies
  FOR EACH ROW
  EXECUTE FUNCTION set_updated_at();

CREATE INDEX idx_escalations_anomaly_id ON escalations (anomaly_id);

CREATE TRIGGER trg_escalations_set_updated_at
  BEFORE UPDATE ON escalations
  FOR EACH ROW
  EXECUTE FUNCTION set_updated_at();

CREATE INDEX idx_audit_log_table_record ON audit_log (table_name, record_id);

CREATE RULE audit_log_no_update AS
  ON UPDATE TO audit_log
  DO INSTEAD (
    SELECT (1 / 0)
  );

CREATE RULE audit_log_no_delete AS
  ON DELETE TO audit_log
  DO INSTEAD (
    SELECT (1 / 0)
  );

CREATE TABLE IF NOT EXISTS schema_migrations (
  version TEXT PRIMARY KEY,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
INSERT INTO schema_migrations (version) VALUES ('001_initial_schema');

COMMIT;
