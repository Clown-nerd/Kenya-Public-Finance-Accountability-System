# Right of reply and data corrections

KPFAS indicators are review prompts, not findings of wrongdoing. A named entity may provide a reply or request correction of an entity name, amount, period, source attribution, or parsed finding.

## Submitting a request

Open an issue in the project repository with the relevant anomaly or source-record ID, the source URL, the specific field or description in dispute, and supporting authoritative material. Do not post confidential, personal, or legally restricted information in a public issue. Keep a reply focused on the data and source evidence.

## Maintainer review

1. A maintainer acknowledges the request and identifies the relevant source row and downstream indicators.
2. The maintainer compares the request with the linked source and any supplied authoritative documents. The entity's response is considered before an indicator is escalated.
3. If the record is incorrect, the maintainer corrects the source row or marks it as disputed/unverified where a correction cannot yet be confirmed, then reruns affected detections.
4. If the source record is accurate but context is material, the response and context are linked or summarized neutrally with the record, without implying culpability.
5. The maintainer posts the outcome and rationale in the issue. Changes to reviewer status remain in the append-only audit log; correction of source facts does not erase the historical review record.

No automatic external notification is sent when an issue is created or an anomaly is escalated. Any further communication is a separate, documented human decision. This repository does not promise a fixed response time.
