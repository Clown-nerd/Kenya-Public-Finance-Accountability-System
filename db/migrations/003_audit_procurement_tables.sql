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

CREATE TABLE procurement_records (
    id SERIAL PRIMARY KEY,
    ppra_reference TEXT NOT NULL UNIQUE,
    ministry_id INTEGER NOT NULL REFERENCES ministries(id) ON DELETE RESTRICT,
    supplier_name TEXT NOT NULL,
    contract_value BIGINT NOT NULL CHECK (contract_value > 0),
    award_date DATE NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_audit_reports_ministry_year ON audit_reports(ministry_id, financial_year_id);
CREATE INDEX idx_audit_findings_report_id ON audit_findings(audit_report_id);
CREATE INDEX idx_audit_findings_status_repeat ON audit_findings(status, repeat_flag);
CREATE INDEX idx_procurement_records_ministry_date ON procurement_records(ministry_id, award_date);
CREATE INDEX idx_procurement_records_supplier ON procurement_records(supplier_name);
