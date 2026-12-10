# V6 N5.1 — inventory and integration boundary

Baseline 94ad0ffe7166d87855e0841ac6d94e08f49a9b01. N5 uses existing Core services; no new executor, duplicate learning database or global regeneration. Acceptance of implementation is distinct from N7 host verification.

| Domain | Canonical owner | Input and persistence | Authority / downstream |
|---|---|---|---|
| Mission observations | learning.mjs | mission_criterion_results, evidence, events, missions and mission_plans | project-scoped read; reconstruct exact receipt and source hash; no inferred cause |
| Structured reports / receipt proposals | learning-curation.mjs | learning_experience_proposals / learning_curation_revisions | agent may propose; creator reviews and links; no execution authority |
| Recurrence and Foundation feedback | continuous-improvement.mjs | current recurrence / compensation signals → foundation_academy_links and foundation_incremental_proposals | creator exact signal hash; no auto-apply; same Core instance |
| Entity version history | entity-history.mjs | immutable academy_entity_versions, staged package hashes and parents | creator registers, reads source, captures baseline; scoped metadata read |
| Structural evolution | entity-evolution.mjs | entity_evolution_revisions, entity_archive_retirements | creator review; archive retirement not installation |
| Evaluation / promotion | evaluations.mjs, promotion-gate.mjs, chamber.mjs | exact trial, archived package, managed worktree, review and gate | separate review and canonical installation; graduation legacy record is not activation |
| Active installation | academy/staging.mjs and server candidate events | package/diff, journal, candidate reducer, gate | creator, exact package/approval; rollback preserves conflicts |
| Arsenal | tool-forge.mjs, forge-trials.mjs, forge-mission-use.mjs | staged packages, trial and per-mission receipts | no sandbox claim; promotion separate |
| Foundation | foundation/incremental-evolution.mjs and foundation jobs | persisted proposals, ownership, materialization | localized application and rollback in N5.7–8 |
| Host / UI | Core HTTP registry, MCP definitions/core-client, portal desk and human intents | project-bound data; no admin token in App | native action migration in N5.11 |

N1 registry roles now match service authority for curation review/link, history registration/baseline/restore preview and source/trace reads. Read-only learning projection receives the same principal context as capture. Continuous improvement is initialized once alongside other Core services rather than on each POST; GET remains a read-only projection. Existing HTTP/MCP routes and stored formats retained. N2 desk consumes the same curation instance; N3/N4 evidence is not promoted by an agent report. No data or project modifications.

## Ordered implementation boundaries
- N5.2: collect and retain project-scoped observations and structured reports with epistemic provenance, exact replay/dedupe and evidence limitations. Existing receipt classifier remains authoritative for bound receipts; free-form references remain claims.
- N5.3: curation decisions, contradiction/redundancy handling, history, no activation authority.
- N5.4: stage a successor with exact version/parent/package and reviewable provenance, no activation. Graduation/activation belongs to N5.5–6.
- N5.7–12: Foundation/Arsenal/native domain journeys and audit, not claimed here.

Regression contract: tests/v6-n5-authority.test.mjs. Tests prepared, host and final CI reserved for N7. No claim of execution here. Existing N4 Chromium failure remains separately recorded.
