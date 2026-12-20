# Kenya Public Finance Accountability System (KPFAS)

KPFAS is an early-stage platform for collecting public-finance source documents and supporting human review. It does not currently produce anomaly findings or determine wrongdoing.

## Quick start (5 commands)

Run these commands from the repository root after cloning the repository:

```sh
cp .env.example .env
docker compose up -d
npm ci
npm run migrate
npm run dev
```

The API listens on `http://localhost:3001`; its liveness endpoint is `/api/health`. PostgreSQL and Redis are provided by Docker Compose. The API's current readiness route is a placeholder and does not yet verify live connections.

For browser-based scrapers, install the Playwright Chromium browser once with `npx playwright install chromium`. OAG, COB, and Gazette scrapers require PostgreSQL migrations to have run. The PPRA scraper currently extracts and reports rows without persisting them.

## Architecture

```mermaid
flowchart LR
  OAG[Office of the Auditor-General] --> Scrapers
  COB[Controller of Budget] --> Scrapers
  PPRA[Public Procurement Regulatory Authority] --> Scrapers
  Gazette[Kenya Gazette] --> Scrapers
  Scrapers[apps/scrapers] --> PostgreSQL
  API[Fastify API<br/>apps/api] --> PostgreSQL
  API --> Redis
  Review[Human review<br/>not implemented] -. future .-> API
```

The API factory, server entry point, routes, and environment validation live under `apps/api`. Existing scraper implementations live under `apps/scrapers/src/scrapers`. SQL migrations live under `apps/api/src/db/migrations`; CLI utilities live under `scripts`.

## Data sources

The scraper modules target public source sites:

| Source                                         | Site                                          | Current ingestion state                                       |
| ---------------------------------------------- | --------------------------------------------- | ------------------------------------------------------------- |
| Office of the Auditor-General (OAG)            | [oagkenya.go.ke](https://www.oagkenya.go.ke/) | PDF discovery/download and database persistence code exists   |
| Controller of Budget (COB)                     | [cob.go.ke](https://cob.go.ke/)               | PDF discovery/download and database persistence code exists   |
| Public Procurement Regulatory Authority (PPRA) | [tenders.go.ke](https://tenders.go.ke/)       | Extraction code exists; no persistence implementation         |
| Kenya Gazette                                  | [new.kenyalaw.org](https://new.kenyalaw.org/) | Issue discovery/download and database persistence code exists |

Availability, terms, and licensing for each source should be checked before running collection jobs. Scraping is not scheduled automatically.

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
| `anomalies`           | Anomaly records; no detection rules currently populate this table         |
| `escalations`         | Escalation records; no escalation workflow currently populates this table |
| `audit_log`           | Ingestion audit entries                                                   |
| `schema_migrations`   | Migration filenames, SHA-256 checksums, and applied timestamps            |

The current schema is defined in `001_initial_schema.sql`, `002_cob_reports_table.sql`, and `003_gazette_issues.sql` under `apps/api/src/db/migrations`.

### Migration numbering

The inherited migration set was numbered `001`, `004`, and `005`; files for `002` and `003` were missing. The COB and Gazette migrations have been renumbered consecutively as `002` and `003`. For fresh databases, `npm run migrate` applies all SQL files in order and stores each file's checksum. It fails on numbering gaps, unknown/legacy migration records, missing checksums, or a checksum mismatch. Existing databases recorded by the old runner have no checksums and require a backed-up, reviewed migration-history conversion before use with this runner.

## Running scrapers

Use the scripts from the repository root:

```sh
npm run scrape:oag
npm run scrape:cob
npm run scrape:ppra
npm run scrape:gazette
```

OAG, COB, and Gazette downloads use `STORAGE_ROOT` (default `./storage`) and write report metadata to PostgreSQL. PPRA currently prints an extraction summary and validation errors; it does not save contracts. Runs make live requests to the source sites, so run them deliberately and observe the sites' terms and availability.

## Development checks

```sh
npm run lint
npm run typecheck
npm test
npm run format:check
```

The automated CI workflow runs dependency installation, lint, typecheck, and tests. The health endpoint test does not require external services; the CI job also provides PostgreSQL for database-backed test additions.

## Current status

- The API currently exposes only liveness and placeholder readiness routes.
- The database schema and checksum-verified migration runner are present.
- OAG, COB, PPRA, and Gazette scraper code is organized under `apps/scrapers`; the CLI commands invoke the existing implementations.
- PPRA extraction is not persisted. Scraper failures and persistence are not yet coordinated through a shared transaction.
- There are no production data seeds. The previous development seed contained fabricated entities and anomaly assertions and has been removed to avoid presenting invented data as real findings.
- Anomaly detection, a public dashboard, authenticated review/escalation workflows, and a data correction process are not implemented.
