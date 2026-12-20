# Data dictionary

Monetary columns are stored as PostgreSQL `BIGINT` whole Kenyan shillings (KES), unless noted otherwise. `JSONB` fields hold structured JSON. Database table definitions are in `apps/api/src/db/migrations`; `schema_migrations` is created by `scripts/migrate.ts`.

## `ministries`

| Column               | Meaning                           |
| -------------------- | --------------------------------- |
| `id`                 | Internal primary key.             |
| `name`               | Entity name; unique.              |
| `code`               | Entity code; unique.              |
| `type`               | `national` or `county`.           |
| `parent_ministry_id` | Optional parent entity reference. |
| `created_at`         | Row creation timestamp.           |

## `financial_years`

| Column       | Meaning                                 |
| ------------ | --------------------------------------- |
| `id`         | Internal primary key.                   |
| `label`      | Unique `YYYY/YYYY` label.               |
| `start_date` | Inclusive period start.                 |
| `end_date`   | Period end; must be after `start_date`. |
| `created_at` | Row creation timestamp.                 |

## `budget_allocations`

| Column              | Meaning                                        |
| ------------------- | ---------------------------------------------- |
| `id`                | Internal primary key.                          |
| `ministry_id`       | Allocated-to entity reference.                 |
| `financial_year_id` | Applicable financial year reference.           |
| `vote_head`         | Source vote-head label.                        |
| `allocated_amount`  | Whole KES allocation (`BIGINT`, non-negative). |
| `created_at`        | Row creation timestamp.                        |
| `source_url`        | Source document URL, nullable.                 |

## `disbursements`

| Column              | Meaning                                                              |
| ------------------- | -------------------------------------------------------------------- |
| `id`                | Internal primary key.                                                |
| `ministry_id`       | Recipient entity reference.                                          |
| `financial_year_id` | Applicable financial year reference.                                 |
| `quarter`           | Quarter label (`Q1`–`Q4`).                                           |
| `amount_disbursed`  | Whole KES amount (`BIGINT`, non-negative).                           |
| `cob_approved`      | Whether the source record marks the disbursement approved by COB.    |
| `created_at`        | Row creation timestamp.                                              |
| `vote_head`         | Optional vote-head attribution; existing sources may not provide it. |
| `source_url`        | Source document URL, nullable.                                       |

## `audit_reports`

| Column              | Meaning                                                  |
| ------------------- | -------------------------------------------------------- |
| `id`                | Internal primary key.                                    |
| `ministry_id`       | Associated entity reference, nullable when not resolved. |
| `financial_year_id` | Reported financial year reference.                       |
| `source_url`        | Unique source document URL.                              |
| `raw_pdf_path`      | Local path or storage key for the downloaded document.   |
| `title`             | Source or parsed report title, nullable.                 |
| `entity_type`       | Parsed entity classification, nullable.                  |
| `entity_label`      | Parsed entity label, nullable.                           |
| `content_hash`      | Content hash for deduplication/audit.                    |
| `raw_parsed_json`   | Optional raw parser output (`JSONB`).                    |
| `parsed_at`         | Parse timestamp, nullable.                               |
| `created_at`        | Row creation timestamp.                                  |

## `audit_findings`

| Column            | Meaning                                             |
| ----------------- | --------------------------------------------------- |
| `id`              | Internal primary key.                               |
| `audit_report_id` | Parent audit report reference.                      |
| `finding_type`    | Source finding category or label.                   |
| `amount`          | Optional whole KES amount (`BIGINT`).               |
| `description`     | Parsed finding text.                                |
| `status`          | Source finding status (`resolved` or `unresolved`). |
| `repeat_flag`     | Source/parser repeat-finding indicator.             |
| `created_at`      | Row creation timestamp.                             |

## `procurement_records`

| Column           | Meaning                                        |
| ---------------- | ---------------------------------------------- |
| `id`             | Internal primary key.                          |
| `ppra_reference` | Unique procurement source reference.           |
| `ministry_id`    | Procuring entity reference.                    |
| `supplier_name`  | Supplier name as recorded by the source.       |
| `contract_value` | Whole KES contract value (`BIGINT`, positive). |
| `award_date`     | Recorded award date.                           |
| `created_at`     | Row creation timestamp.                        |
| `source_url`     | Source document URL, nullable.                 |

## `cob_reports`

| Column              | Meaning                                                |
| ------------------- | ------------------------------------------------------ |
| `id`                | Internal primary key.                                  |
| `title`             | Report title.                                          |
| `financial_year_id` | Reported financial year reference.                     |
| `quarter_label`     | Report quarter label.                                  |
| `government_level`  | `national` or `county`.                                |
| `source_url`        | Unique source document URL.                            |
| `raw_pdf_path`      | Local path or storage key for the downloaded document. |
| `content_hash`      | Content hash for deduplication/audit.                  |
| `parsed_at`         | Parse timestamp, nullable.                             |
| `created_at`        | Row creation timestamp.                                |

## `gazette_issues`

| Column          | Meaning                                                |
| --------------- | ------------------------------------------------------ |
| `id`            | Internal primary key.                                  |
| `title`         | Gazette issue title.                                   |
| `issue_number`  | Positive issue number.                                 |
| `gazette_date`  | Gazette publication date.                              |
| `issue_type`    | `special` or `weekly`.                                 |
| `is_supplement` | Whether the issue is marked as a supplement.           |
| `source_url`    | Unique source document URL.                            |
| `raw_pdf_path`  | Local path or storage key for the downloaded document. |
| `content_hash`  | Content hash for deduplication/audit.                  |
| `parsed_at`     | Parse timestamp, nullable.                             |
| `created_at`    | Row creation timestamp.                                |

## `anomalies`

| Column              | Meaning                                                                            |
| ------------------- | ---------------------------------------------------------------------------------- |
| `id`                | Internal primary key.                                                              |
| `rule_id`           | Explainable detection rule identifier.                                             |
| `severity`          | Rule-assigned review priority (`low`, `medium`, `high`, `critical`).               |
| `ministry_id`       | Associated entity reference.                                                       |
| `financial_year_id` | Associated financial year reference.                                               |
| `description`       | Neutral, plain-language indicator summary.                                         |
| `sources`           | Source URLs (`TEXT[]`).                                                            |
| `status`            | `open`, `reviewed`, or `escalated`; status changes require the reviewer workflow.  |
| `created_at`        | Row creation timestamp.                                                            |
| `updated_at`        | Last row update timestamp.                                                         |
| `evidence_json`     | Structured evidence references (`JSONB`); amount references are whole-KES strings. |
| `fingerprint`       | Unique rule/evidence identity used for idempotent detection writes.                |

## `escalations` (legacy, inactive)

This legacy table is not exposed by the API, is not written by the current application, and does not send notifications. Escalation decisions now use the anomaly status and audit log.

| Column         | Meaning                                                  |
| -------------- | -------------------------------------------------------- |
| `id`           | Internal primary key.                                    |
| `anomaly_id`   | Anomaly reference.                                       |
| `target`       | Legacy target enum (`EACC`, `DCI`, `DPP`, `Parliament`). |
| `notified_at`  | Legacy notification timestamp field.                     |
| `status`       | Legacy notification workflow status.                     |
| `content_hash` | Legacy content hash.                                     |
| `updated_at`   | Last row update timestamp.                               |

## `audit_log`

| Column         | Meaning                                                                          |
| -------------- | -------------------------------------------------------------------------------- |
| `id`           | Monotonic primary key and chain order.                                           |
| `record_id`    | ID of the affected source or anomaly record.                                     |
| `table_name`   | Affected table name.                                                             |
| `content_hash` | Hash of the event payload.                                                       |
| `created_at`   | Database event timestamp.                                                        |
| `prev_hash`    | Previous entry hash, or the zero hash for the first entry.                       |
| `entry_hash`   | Hash of this event and its preceding hash.                                       |
| `actor_id`     | Human reviewer or system actor identifier, nullable for legacy ingestion events. |
| `action`       | Event action label, nullable for legacy ingestion events.                        |
| `reason`       | Human-provided reason or system event explanation, nullable.                     |

## `schema_migrations`

| Column       | Meaning                                                   |
| ------------ | --------------------------------------------------------- |
| `version`    | Ordered SQL migration filename; primary key.              |
| `checksum`   | SHA-256 checksum recorded when the migration was applied. |
| `applied_at` | Migration application timestamp.                          |

## `system_metadata`

| Column       | Meaning                                                           |
| ------------ | ----------------------------------------------------------------- |
| `key`        | Metadata key; primary key.                                        |
| `value`      | Metadata value (`JSONB`), including the synthetic demo-mode flag. |
| `updated_at` | Last metadata update timestamp.                                   |
