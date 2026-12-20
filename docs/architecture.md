# Architecture

```mermaid
flowchart LR
  Sources[OAG / COB / PPRA / Kenya Gazette] --> Scrapers[apps/scrapers]
  Scrapers --> DB[(PostgreSQL)]
  DB --> API[Fastify API]
  API --> Web[React public dashboard]
  API --> Review[Authenticated reviewer action]
  Review --> Log[Append-only hash-chained audit_log]
  Review -. no outbound notification .-> NoNotify[No external delivery]
  Worker[BullMQ detection worker] --> DB
  CLI[Detection CLI] --> DB
```

## Components

- `apps/scrapers` contains the existing source discovery and ingestion code. Collection is opt-in and must comply with each source's terms and robots policy.
- `apps/api` provides validated, paginated public read endpoints, CSV exports, OpenAPI documentation, explainable detection rules, and the authenticated reviewer status action.
- `apps/web` is a responsive read-only React/Vite dashboard. Synthetic demo mode is shown with a persistent warning banner.
- PostgreSQL stores source records, anomaly evidence, reviewer state, and the audit chain. Redis is used by the optional BullMQ worker.
- `scripts` contains migration, detection, audit verification, scraper scheduling, and demo-seed commands.

## Trust boundaries and workflow

Scraper output is source material, not verified evidence. Detection modules are deterministic and store record references and source URLs; they do not infer intent or generate allegations. Public API endpoints are read-only.

Reviewer JWTs must be issued by a trusted identity system. Required claims are a non-empty `sub` and one of `reviewer`, `senior_reviewer`, or `admin` in `role`. A reviewer may mark an open anomaly as reviewed. Only a senior reviewer or admin may move a reviewed anomaly to escalated. Both transitions require a reason and are committed with an audit-log entry in one database transaction. A database trigger rejects status changes outside that workflow.

Escalation is an internal status only. There is no email, webhook, or automatic notification to EACC, DCI, DPP, Parliament, or another external body. A separate human decision is required for any external communication.

See [the data dictionary](./data-dictionary.md), [source terms](./data-source-terms.md), and [correction process](./data-corrections.md).
