-- ============================================================
-- KPFAS Core Financial Tracking Tables
-- Migration: 001_core_financial_tables.sql
-- ============================================================

CREATE TABLE ministries (
    id                  SERIAL PRIMARY KEY,
    name                TEXT NOT NULL UNIQUE,
    code                TEXT NOT NULL UNIQUE,
    type                TEXT NOT NULL CHECK (type IN ('national', 'county')),
    parent_ministry_id  INTEGER REFERENCES ministries(id) ON DELETE SET NULL,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_ministries_type             ON ministries (type);
CREATE INDEX idx_ministries_parent_ministry  ON ministries (parent_ministry_id);


CREATE TABLE financial_years (
    id          SERIAL PRIMARY KEY,
    label       TEXT NOT NULL UNIQUE CHECK (label ~ '^\d{4}/\d{4}$'),
    start_date  DATE NOT NULL,
    end_date    DATE NOT NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_financial_years_date_order CHECK (end_date > start_date)
);


CREATE TABLE budget_allocations (
    id                  SERIAL PRIMARY KEY,
    ministry_id         INTEGER NOT NULL REFERENCES ministries(id)      ON DELETE RESTRICT,
    financial_year_id   INTEGER NOT NULL REFERENCES financial_years(id) ON DELETE RESTRICT,
    vote_head           TEXT NOT NULL,
    allocated_amount    INTEGER NOT NULL CHECK (allocated_amount >= 0),
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_budget_allocations_ministry_year_vote
        UNIQUE (ministry_id, financial_year_id, vote_head)
);

CREATE INDEX idx_budget_allocations_ministry_year
    ON budget_allocations (ministry_id, financial_year_id);


CREATE TABLE disbursements (
    id                  SERIAL PRIMARY KEY,
    ministry_id         INTEGER NOT NULL REFERENCES ministries(id)      ON DELETE RESTRICT,
    financial_year_id   INTEGER NOT NULL REFERENCES financial_years(id) ON DELETE RESTRICT,
    quarter             TEXT NOT NULL CHECK (quarter IN ('Q1', 'Q2', 'Q3', 'Q4')),
    amount_disbursed    INTEGER NOT NULL CHECK (amount_disbursed >= 0),
    cob_approved        BOOLEAN NOT NULL DEFAULT FALSE,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_disbursements_ministry_year_quarter
        UNIQUE (ministry_id, financial_year_id, quarter)
);

CREATE INDEX idx_disbursements_ministry_year
    ON disbursements (ministry_id, financial_year_id);
