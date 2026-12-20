# Kenya Public Finance Accountability System (KPFAS)

KPFAS is an early-stage platform for collecting public-finance source documents and surfacing explainable indicators for human review. An indicator is not a finding of wrongdoing. The public API and a minimal dashboard provide read-only access to the persisted source data.

## Quick start (5 commands)

Run these commands from the repository root after cloning the repository:

```sh
cp .env.example .env
docker compose up -d
npm ci
npm run migrate && npm run seed:demo
npm run dev:all
```

The dashboard is at `http://localhost:5173`, the API at `http://localhost:3001`, and the OpenAPI UI at `http://localhost:3001/documentation`. PostgreSQL and Redis are provided by Docker Compose. `npm run seed:demo` inserts clearly labeled synthetic examples and turns on a persistent dashboard banner; these records are not real source data or findings. Omit that command when using a database containing only collected source records. The API's readiness route remains a placeholder and does not yet verify live connections.

For browser-based scrapers, install the Playwright Chromium browser once with `npx playwright install chromium`. OAG, COB, and Gazette scrapers require PostgreSQL migrations to have run. The PPRA scraper currently extracts and reports rows without persisting them.

## Architecture

```mermaid
flowchart LR
  OAG[Office of the Auditor-General] --> Scrapers
  COB[Controller of Budget] --> Scrapers
  PPRA[Public Procurement Regulatory Authority] --> Scrapers
  Gazette[Kenya Gazette] --> Scrapers
  Scrapers[apps/scrapers] --> PostgreSQL
  Web[React dashboard<br/>apps/web] --> API[Fastify read-only API<br/>apps/api]
  API --> PostgreSQL
  API --> Redis
  Review[Human review] -. manual review only .-> Web
```

The API factory, server entry point, routes, and environment validation live under `apps/api`. The React/Vite dashboard lives under `apps/web`. Existing scraper implementations live under `apps/scrapers/src/scrapers`. SQL migrations live under `apps/api/src/db/migrations`; CLI utilities live under `scripts`.

## Data sources

The scraper modules target public source sites:

| Source                                         | Site                                          | Current ingestion state                                       |
| ---------------------------------------------- | --------------------------------------------- | ------------------------------------------------------------- |
| Office of the Auditor-General (OAG)            | [oagkenya.go.ke](https://www.oagkenya.go.ke/) | PDF discovery/download and database persistence code exists   |
| Controller of Budget (COB)                     | [cob.go.ke](https://cob.go.ke/)               | PDF discovery/download and database persistence code exists   |
| Public Procurement Regulatory Authority (PPRA) | [tenders.go.ke](https://tenders.go.ke/)       | Extraction code exists; no persistence implementation         |
| Kenya Gazette                                  | [new.kenyalaw.org](https://new.kenyalaw.org/) | Issue discovery/download and database persistence code exists |

Availability, terms, and licensing for each source should be checked before running collection jobs; no source licence is asserted by this project. See [docs/data-source-terms.md](./docs/data-source-terms.md). Scraping is not scheduled automatically.

## Database schema overview

Migrations create the following tables:

| Table                 | Purpose                                                                   |
| --------------------- | ------------------------------------------------------------------------- |
| `ministries`          | National and county entities, with optional parent relationships          |
| `financial_years`     | Financial-year labels and date boundaries                                 |
| `budget_allocations`  | Allocations by entity, year, and vote head                                |
| `disbursements`       | Quarterly amounts and Controller of Budget approval flag                  |
| `audit_reports`       | OAG report metadata and local PDF paths                                   |
| `audit_findings`      | Findings associated with an audit report                                  |
| `procurement_records` | PPRA contract and supplier metadata                                       |
| `cob_reports`         | COB report metadata, financial year, quarter, and government level        |
| `gazette_issues`      | Gazette issue metadata, dates, types, and local PDF paths                 |
| `anomalies`           | Explainable rule indicators and structured evidence for review            |
| `escalations`         | Escalation records; no escalation workflow currently populates this table |
| `audit_log`           | Ingestion audit entries                                                   |
| `schema_migrations`   | Migration filenames, SHA-256 checksums, and applied timestamps            |
| `system_metadata`     | Small persistent flags, including whether synthetic demo data is enabled  |

The current schema is defined by the ordered SQL migrations under `apps/api/src/db/migrations`.

All monetary amounts are whole Kenyan shillings (KES) stored as PostgreSQL `BIGINT`; values are not represented in thousands or millions.

### Migration numbering

The inherited migration set was numbered `001`, `004`, and `005`; files for `002` and `003` were missing. The COB and Gazette migrations have been renumbered consecutively as `002` and `003`. For fresh databases, `npm run migrate` applies all SQL files in order and stores each file's checksum. It fails on numbering gaps, unknown/legacy migration records, missing checksums, or a checksum mismatch. Existing databases recorded by the old runner have no checksums and require a backed-up, reviewed migration-history conversion before use with this runner.

Migration `004_audit_log_chain.sql` adds the audit-log hash chain. New audit entries are serialized under a transaction-scoped PostgreSQL advisory lock and include their previous hash; a trigger rejects updates and deletes with an explicit error. Verify the complete chain with `npm run verify:audit-log`.

## Running scrapers

Use the scripts from the repository root:

```sh
npm run scrape:oag
npm run scrape:cob
npm run scrape:ppra
npm run scrape:gazette
```

OAG, COB, and Gazette downloads use `STORAGE_ROOT` (default `./storage`) and write report metadata to PostgreSQL. PPRA currently prints an extraction summary and validation errors; it does not save contracts. Runs make live requests to the source sites, so run them deliberately and observe the sites' terms and availability.

The scrapers send a descriptive `SCRAPER_USER_AGENT`, check each requested path against the source site's `robots.txt` (and fail closed if the policy cannot be retrieved), wait between requests, and retry transient failures with exponential backoff. Tune `SCRAPER_DELAY_MS`, `SCRAPER_MAX_RETRIES`, and `SCRAPER_USER_AGENT` in `.env`. To run all scrapers on a cron schedule, set `SCRAPER_SCHEDULE_CRON` and start `npm run schedule:scrapers`; the scheduler is opt-in and does not run automatically with the API.

## How anomalies are detected

Detection rules are deterministic, operate on persisted source rows, and store their `rule_id`, severity, neutral description, structured `evidence_json` references, and source URLs. Rule fingerprints make database writes idempotent. Run `npm run detect:anomalies` after applying migrations; start `npm run detect:worker` to accept the same runner through BullMQ, or use `npm run detect:anomalies -- --enqueue` to queue a run.

All monetary amounts and configured amounts below are whole KES. The non-statutory review thresholds are configuration defaults, not Kenyan procurement rules:

| Rule                            | Trigger and default threshold                                                                                                                                                                                                                                                                                                                                      | Known false positives / limitations                                                                                                                               |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `over_budget_disbursement`      | Sum quarterly disbursements for a ministry/year/vote head is greater than its recorded budget allocation.                                                                                                                                                                                                                                                          | Rows without a vote head are skipped; late budget revisions, classification changes, or incomplete quarterly data can distort comparisons.                        |
| `repeat_audit_finding`          | A current-year finding has `repeat_flag = true` and a matching finding type for the same ministry in the immediately preceding financial year.                                                                                                                                                                                                                     | Finding types are matched by normalized text; changed wording, broad categories, or incorrect repeat flags can misclassify records.                               |
| `unresolved_large_finding`      | Finding status is unresolved and amount is at least `UNRESOLVED_AMOUNT_THRESHOLD_KES` (default KES 100,000,000).                                                                                                                                                                                                                                                   | The recorded amount may be an estimate, aggregate exposure, or differently scoped from a cash loss; amount/status extraction can be incomplete.                   |
| `supplier_concentration`        | A supplier has at least two recorded awards and at least `SUPPLIER_CONCENTRATION_PERCENT` (default 80%) of the ministry's recorded contract value for that year.                                                                                                                                                                                                   | Sole-source mandates, specialized markets, missing awards, supplier-name variants, and incomplete procurement data can create apparent concentration.             |
| `procurement_threshold_pattern` | A cluster of at least three awards falls between `PROCUREMENT_NEAR_THRESHOLD_PERCENT` (default 95%) of `PROCUREMENT_THRESHOLD_KES` and that configured threshold; separately, two awards to the same supplier within `SPLIT_AWARD_WINDOW_DAYS` (default 14) are surfaced for review. Threshold clustering is disabled unless a threshold is explicitly configured. | Applicable thresholds depend on procurement category and method; no statutory threshold is assumed. Close or similar-sized awards may be legitimate or unrelated. |
| `unapproved_disbursement`       | A positive disbursement is recorded while `cob_approved = false`.                                                                                                                                                                                                                                                                                                  | Source timing, corrections, or incomplete approval data can leave statuses temporarily inconsistent.                                                              |

These are review indicators, not conclusions about misconduct. Each rule's source rows and known limitations must be checked by a human.

## API and dashboard

Public data endpoints validate query parameters and return paginated JSON by default. Every list endpoint also supports CSV with `?format=csv`; `page` and `perPage` (maximum 100) apply to either format.

| Endpoint                          | Optional filters                              |
| --------------------------------- | --------------------------------------------- |
| `/api/ministries`                 | —                                             |
| `/api/financial-years`            | —                                             |
| `/api/budget-allocations`         | `ministryId`, `yearId`                        |
| `/api/disbursements`              | `ministryId`, `yearId`                        |
| `/api/audit-reports`              | `ministryId`, `yearId`                        |
| `/api/audit-findings`             | `ministryId`, `yearId`                        |
| `/api/procurement`                | `ministryId`, `yearId`                        |
| `/api/anomalies`                  | `ministryId`, `yearId`, `severity`, `status`  |
| `/api/anomalies/:id`              | Returns the indicator and structured evidence |
| `PATCH /api/anomalies/:id/status` | Authenticated human review action             |

`/api/meta` reports whether synthetic demo data is enabled. The dashboard reads this flag and displays a prominent demo-data notice whenever it is enabled. The overview compares recorded allocations, disbursements, and audit reports for a selected financial year; it currently reads at most the first 100 rows per record group. The anomaly view supports filters, pagination, and evidence/source links. Start only the API with `npm run dev`, the dashboard with `npm run dev:web`, or both with `npm run dev:all`.

To load the synthetic example records at any time, run `npm run seed:demo` after migrating. All demo entities and source titles are marked `DEMO ONLY`, and their URLs use the reserved `example.invalid` domain. The seed can be rerun safely; detection is run afterward to populate synthetic indicators. The database retains the demo-mode flag so the dashboard continues showing its notice.

## Responsible review and escalation

The public dashboard is read-only. Reviewer actions use `PATCH /api/anomalies/:id/status` with a signed Bearer JWT and JSON body such as `{"status":"reviewed","reason":"Checked the linked source records."}`. Tokens must contain a non-empty `sub` and a `role` claim. `reviewer` can move `open` to `reviewed`; `senior_reviewer` and `admin` can also move `reviewed` to `escalated`. No other status transition is allowed. Production must use a unique `JWT_SECRET` of at least 32 characters and a trusted token issuer; the built-in development default and `.env.example` placeholders are rejected in production.

Each successful transition updates the anomaly and adds an `audit_log` entry containing actor, timestamp, action, reason, and hash-chain fields in the same transaction. The database rejects direct status changes and invalid transitions. Legacy statuses without authenticated reviewer provenance are migrated to `open` and recorded in the audit log.

Escalation is an internal human decision only. KPFAS does not automatically notify EACC, DCI, DPP, Parliament, or any other body. Reviewers must independently verify sources, context, and any right of reply before deciding on external communication. See [DISCLAIMER.md](./DISCLAIMER.md), [docs/architecture.md](./docs/architecture.md), and the [right-of-reply and correction process](./docs/data-corrections.md).

## Development checks

```sh
npm run lint
npm run typecheck
npm test
npm run format:check
npm run build:web
```

The automated CI workflow runs dependency installation, lint, typecheck, and tests. The health endpoint test does not require external services; the CI job also provides PostgreSQL for database-backed test additions.

## Current status

- The Fastify API exposes validated, paginated, read-only data endpoints, CSV exports, anomaly evidence, and OpenAPI documentation.
- Reviewer JWT actions enforce `open -> reviewed -> escalated` transitions, role checks, and audit-log recording; there is no automatic external notification.
- A responsive Vite/React dashboard provides a selected-year ministry snapshot and filtered anomaly/evidence view.
- The database schema and checksum-verified migration runner are present.
- Audit-log entries are append-only and linked by a verifiable SHA-256 chain; `npm run verify:audit-log` checks the stored links and entry hashes.
- OAG, COB, PPRA, and Gazette scraper code is organized under `apps/scrapers`; the CLI commands invoke the existing implementations.
- OAG, COB, and Gazette record writes and audit entries commit together; a failed write removes the newly downloaded PDF. PPRA extraction is not persisted.
- PostgreSQL integration tests exercise ingestion rollback, audit-log immutability/hash-chain verification, idempotent detection, and the authenticated reviewer workflow in CI.
- Six explainable anomaly rules and their BullMQ/CLI runners are implemented; procurement threshold matching remains inactive until a threshold is configured.
- The optional demo seed contains synthetic-only records, uses a reserved non-resolving source domain, and activates a visible dashboard warning. It is not production source data.
- The dashboard is read-only; reviewers use the authenticated API action. The right-of-reply and correction process is documented in `docs/data-corrections.md`.
