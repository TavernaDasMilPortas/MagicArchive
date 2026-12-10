# V6 — N5.1–N5.4 development checkpoint (2026-12-10)

Branch: magicarchive-post-pilot-v6. Baseline 94ad0ffe7166d87855e0841ac6d94e08f49a9b01. No release, main merge, active installation, or user project modification. User reserved final verification to N7.

| Step | Implementation | Commit |
|---|---|---|
| N5.1 | Integration inventory, creator boundaries aligned in HTTP registry, single continuous improvement Core service and authenticated projection context | 33b40971c7e7caf168b80ba47915da051ec4ed07 |
| N5.2 | Exact receipt resolution, separate reported fact/hypothesis from validation, mission/evidence-scoped deduplication, distinct immutable requests and bounded restatements, content integrity and CAS | 0da29dcd2355c4e3c572c852e54ade18446ec67e |
| N5.3 | Human incorporate/replace/archive decisions with related observation assessment, exact revision/hash, prior decision history and no deactivation | 84391f6c3ee1fbc54f901a57ba16e4a9d45495b1 |
| N5.4 | Exact archived predecessor, staged successor, package hash, lineage, diffs, source linkage, retry and canonical read-only native projection preview | 8c3b56f81ff23c075643df551b78afefde942e33 + this checkpoint |

## Canonical workflow
1. Agent uses existing capture_learning_proposal (structured or receipt-backed); creator reviews using existing HTTP curation route, with expectedRelatedHash for explicit incorporate/replace/archive.
2. Capture observed baseline with existing /api/v1/entity-history/baseline-preview and capture-baseline if no archive exists. A baseline is observed bytes, not host activation proof.
3. Creator sends POST /api/v1/academy/successor/preview?project=... with proposalId, expectedRevision, expectedRecordHash, parent {entityId,version,snapshotHash}, reason, impact, risks, and exact files [{relativePath,content}] or competencies for native Custom Agent. Review diff and previewHash.
4. POST /api/v1/academy/successor/prepare with same request plus expectedPreviewHash. Stage, immutable archive and curation link are exact and repeat-safe; existing candidate lifecycle receives a local-user proposal event, not approval. If a prior candidate is unresolved, resolve it before preparing another. The prior installed bytes stay unchanged.
5. The canonical promotion gate requires independent evaluation and exact package evidence. Legacy install must not write native Custom Agent or dossier packages; these require domain-specific gates (N5.5–6 and Foundation N5.7–8). Global/shared grimoire competency registry is not rewritten; project-layer skills and dossiers are candidates only. Rule/decree promotion remains R4 separately gated. Host discovery and execution are unverified.

Notes: conflict assessment compares declared same-subject claims and is not a causal or semantic proof. Free-form run/session IDs are reports, not authenticated host identity. No automated knowledge promotion; no model retraining, quota feature or external executor. A successor draft authored by the creator cannot self-review as an independent reviewer. N5.5 must bind authenticated independent evaluation to this exact archive, including the new domain artifact kinds; N5.6 handles verified activation and rollback. Native GUI action migration belongs to N5.11; final E2E and host proof N7. No claim that these subsequent stages are complete.

Regression files: tests/v6-n5-authority.test.mjs, v6-n5-experience.test.mjs, v6-n5-curation.test.mjs, v6-n5-successor.test.mjs. CI is triggered by commits, not a manual host test. Final tests and evidence remain pending. Existing N4 Chromium timeout not fixed here.
