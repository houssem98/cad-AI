# L27 Cloud jobs

Background tasks that resume after an interruption, take any task on uploaded files, and can run on remote workers. From `docs/roadmap/FREECAD_ROADMAP.md#| Durable jobs | Implemented in code | Crash-safe production queue | P1 |`. Needs L14. Budget in `docs/LOOP_GRAPH.md`; rules in `docs/LOOP_CONVENTIONS.md`.

Target: an interrupted multi-operation job resumes from its last checkpoint, a plain-words task on uploaded files runs as typed operations, and jobs survive the app being closed.

Deciding rule, fixed before T2 starts: T1 to T4 are ticked; the CADBench task `docs/roadmap/FREECAD_ROADMAP.md#- Resume a multi-operation job after interruption` passes in 3 of 3 runs; a killed worker and a killed server each resume a job to the same verified artifact as an uninterrupted run; no job runs twice after a restart; `npm run gate` exits 0; the human's signoff line (T6) is in the Journal.

## Current state (read 2026-12-12)

- `docs/cad-agent/reports/PRODUCTION_READINESS.md#An interrupted job ends failed; none resumes`.
- `docs/cad-agent/reports/PRODUCTION_READINESS.md#Job types are text-to-CAD and STEP-to-CAD; jobs run while the local server runs`.
- The reference keeps tasks running on its servers: `docs/cad-agent/research/PRODUCT_FEATURE_MATRIX.md#| 10 | Background Tasks |`.

## Tasks

- [ ] T1 Resume. needs: none. A job records each verified step; after a worker or server crash it continues from the last checkpoint instead of failing. Evidence: the crash tests quoted; gate exits 0.
- [ ] T2 Custom task. needs: T1. A job type that takes uploaded files and a plain-words instruction, plans typed operations, asks for approval of consequential ones, and runs them. Evidence: the job test on recorded responses quoted; gate exits 0.
- [ ] T3 (human) Hosting. needs: T1. Where remote workers run, who pays, and the isolation each user needs (escalation: deploy and external services). Evidence: the human's decision line in the Journal.
- [ ] T4 Remote workers. needs: T2, T3. The worker protocol over an authenticated channel, one isolated folder per user, quotas; a lost worker's job resumes on another. Evidence: the tests quoted; gate exits 0.
- [ ] T5 Independent check. needs: T4. Council with the jobs, records, operations and AI items. Evidence: the chairman's list in the Journal; gate exits 0.
- [ ] T6 (human) Signoff. needs: T5. The human starts a job, closes the app, and collects the result later. Evidence: the signoff line in the Journal.

## Journal
