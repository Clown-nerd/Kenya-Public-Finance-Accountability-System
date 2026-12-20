# Contributing

Contributions should preserve source traceability, neutral language, and human oversight. Never add fabricated public entities, source records, or findings as if they were real. Synthetic fixtures must be clearly labeled and must not use real-source URLs.

## Development setup

Follow the five-command quick start in [README.md](./README.md). For individual services, use `npm run dev`, `npm run dev:web`, or `npm run dev:all`.

## Checks

Before submitting a change, run:

```sh
npm run format:check
npm run lint
npm run typecheck
npm test
npm run build:web
```

Database-backed integration tests run in CI after the migrations are applied. Locally, set `INTEGRATION_TESTS=1` and point `DATABASE_URL` to a disposable PostgreSQL database before running `npm test`.

## Change expectations

- Add a new ordered migration for schema changes; do not edit an applied migration.
- Keep anomaly rules deterministic, explainable, tested, and non-accusatory. Document thresholds and known false positives.
- Store evidence references and source URLs rather than generated conclusions.
- Preserve the audit chain; reviewer status changes must go through the authenticated route and include a reason.
- Do not add automatic external escalation or notification integrations.
- For source-specific work, review and document applicable terms/licences before collection or redistribution.
- Add or update tests, README material, and relevant documentation for behavior changes.
