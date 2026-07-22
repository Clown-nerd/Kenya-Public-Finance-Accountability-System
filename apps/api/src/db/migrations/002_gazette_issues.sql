BEGIN;

-- KPFAS Migration 002: gazette_issues table / Date: 2026-07-22
--
-- Stores one row per Kenya Gazette issue fetched by the gazette scraper.
-- There is no existing raw-document table for gazette issues in migration 001.
-- This migration adds the minimal schema needed for Layer 2 ingestion:
-- dedup (by source_url), content hashing (for audit_log), and enough metadata
-- for Layer 3 AI parsing to identify appropriation-related notices.
--
-- Supplement-detection note: is_supplement is stored per-row but defaults to
-- false for all rows in the initial backfill because the Supplement flag is
-- only accessible via the site's HTMX filter (not in plain static HTML). A
-- future targeted pass can update these values without re-downloading PDFs.

CREATE TABLE gazette_issues (
    id              SERIAL          PRIMARY KEY,
    title           TEXT            NOT NULL,
    issue_number    INTEGER         NOT NULL CHECK (issue_number > 0),
    gazette_date    DATE            NOT NULL,
    issue_type      TEXT            NOT NULL CHECK (issue_type IN ('special', 'weekly')),
    is_supplement   BOOLEAN         NOT NULL DEFAULT FALSE,
    source_url      TEXT            NOT NULL UNIQUE,
    raw_pdf_path    TEXT            NOT NULL,
    content_hash    TEXT            NOT NULL,
    parsed_at       TIMESTAMPTZ,
    created_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW(),

    CONSTRAINT uq_gazette_issue_date_number UNIQUE (gazette_date, issue_number)
);

-- Allow fast lookup by year (for per-year re-runs and dashboard queries)
CREATE INDEX idx_gazette_issues_gazette_date ON gazette_issues (gazette_date);

-- Support filtering by issue type and supplement flag (Layer 3 routing)
CREATE INDEX idx_gazette_issues_type_supplement ON gazette_issues (issue_type, is_supplement);

-- Support finding unprocessed issues efficiently
CREATE INDEX idx_gazette_issues_parsed_at ON gazette_issues (parsed_at) WHERE parsed_at IS NULL;

INSERT INTO schema_migrations (version) VALUES ('002_gazette_issues');

COMMIT;
