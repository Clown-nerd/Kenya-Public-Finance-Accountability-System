# OAG Scraper (Layer 2, task 1)

Playwright-based scraper for the Office of the Auditor-General's audit
reports at oagkenya.go.ke. Discovers new report PDFs, downloads them, and
records them in `audit_reports` with an append-only `audit_log` entry.

## Where this goes in the monorepo

This module lives in `apps/scrapers/src/scrapers/oag/`. It has no dependency on
anything else in `apps/api` -- it takes a `postgres.Sql` instance and a
storage root path as arguments. Run it through `npm run scrape:oag`; no job
scheduler is configured.

## Files

| File          | Responsibility                                                             |
| ------------- | -------------------------------------------------------------------------- |
| `config.ts`   | OAG category landing pages + scraper tuning (delays, timeouts, retries)    |
| `types.ts`    | Zod schemas for scraped rows and run summaries                             |
| `scrape.ts`   | Playwright navigation + extraction (FY page discovery, report row parsing) |
| `download.ts` | PDF download, `%PDF-` header sanity check, sha256 hash, disk write         |
| `persist.ts`  | DB reads/writes against `audit_reports` and `audit_log`                    |
| `run.ts`      | Orchestrates the above into one full run, returns a `ScrapeRunSummary`     |
| `index.ts`    | Barrel export                                                              |

## What "detect new reports" means here

OAG audit reports are **consolidated PDFs per financial year per entity
category** (e.g. one "Auditor-General's Report on National Government
2024/2025" PDF covers many ministries at once) -- there's no one-PDF-per-
ministry structure on the site. So:

- Dedup happens by `source_url` (the direct PDF link), checked against
  `audit_reports` before downloading anything.
- Per-ministry attribution (which ministry had which finding) is **not**
  resolved here -- that's Layer 3's job, once the AI extraction pipeline
  reads the PDF's internal findings tables.
- Financial-year sub-pages are discovered dynamically from each category's
  landing page (matched by OAG's `/YYYY-YYYY-...` URL slug convention), so a
  brand-new FY appearing on the site is picked up automatically.

## Database schema

`persist.ts` inserts the `financial_year_id`, `source_url`, `raw_pdf_path`,
`title`, `entity_type`, `entity_label`, and `content_hash` fields in
`audit_reports`. It writes a corresponding record to `audit_log`. The database
schema and its migrations live under `apps/api/src/db/migrations/`.

## Not done yet (later Layer 2 tasks)

- A scheduled job wrapping `runOagScraper()`
- Retry/backoff and dead-letter-queue handling at the job level
- Storing raw parsed text/JSON in a JSONB staging table (that's the
  pdfplumber parser's job, a separate task)

## Testing

```bash
npm test                              # unit tests, ~8s, no network access needed
OAG_LIVE_SCRAPE_TEST=1 npm test       # + a live smoke test against the real site
```

The live smoke test isn't run in CI by default -- it exists to catch OAG
restructuring their site (markup or URL convention changes), which no amount
of mocking can catch. Run it locally whenever the scraper starts returning
zero rows unexpectedly.
