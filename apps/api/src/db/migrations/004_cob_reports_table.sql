BEGIN;

-- KPFAS Migration 004: cob_reports table / Date: 2026-07-22

CREATE TABLE cob_reports (
    id SERIAL PRIMARY KEY,
    title TEXT NOT NULL,
    financial_year_id INTEGER NOT NULL REFERENCES financial_years(id) ON DELETE RESTRICT,
    quarter_label TEXT NOT NULL,
    government_level TEXT NOT NULL CHECK (government_level IN ('national', 'county')),
    source_url TEXT NOT NULL UNIQUE,
    raw_pdf_path TEXT NOT NULL,
    content_hash TEXT NOT NULL,
    parsed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_cob_reports_gov_level_year ON cob_reports(government_level, financial_year_id);

INSERT INTO schema_migrations (version) VALUES ('004_cob_reports_table');

COMMIT;
