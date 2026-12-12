# L33 Head-to-head

The measured comparison: the reference and our product on the same CADBench tasks under the roadmap's fair-comparison protocol. From `docs/roadmap/FREECAD_ROADMAP.md#4. Build a benchmark that can actually beat MecAgent` and `docs/roadmap/FREECAD_ROADMAP.md#Fair comparison protocol`. Needs L14. Budget in `docs/LOOP_GRAPH.md`; rules in `docs/LOOP_CONVENTIONS.md`.

Target: a report of raw per-task results for both products, each artifact graded by the same independent checker, with every environment difference disclosed.

Deciding rule, fixed before T2 starts and pre-registered in T1: T0 to T4 are ticked; each product runs every task 3 times with the same prompts, dimensions, retries and acceptance criteria; every failed attempt is recorded; we claim to beat the reference on a metric only when our mean exceeds its mean by more than twice the standard error of the difference across the runs, and the report counts every metric examined; no single run is reported as a stable result; `npm run gate` exits 0; the human's signoff line (T6) is in the Journal.

## Current state (read 2026-12-12)

- The benchmark and its scoring proposal: `docs/roadmap/FREECAD_ROADMAP.md#4. Build a benchmark that can actually beat MecAgent`.
- Nothing of the reference has been run here; it needs one of its hosts (SolidWorks, Inventor or NX), which needs a seat (L9 T0 or L24 T0).

## Tasks

- [ ] T0 (human) Seat and account. needs: none. A host the reference supports, its account on the free plan or above, and sample files only (escalation: running the reference). Evidence: the human's line in the Journal naming host, version and plan.
- [ ] T1 Pre-register. needs: none. Freeze the task list, prompts, starting files, retry count, checker and metric weights in `docs/cad-agent/reports/HEAD_TO_HEAD.md` (new) before any run. Evidence: the commit hash of the frozen protocol.
- [ ] T2 (human) Reference runs. needs: T0, T1. The human runs each task 3 times in the reference and exports each artifact as STEP; the checker grades them. Evidence: the checker's lines quoted.
- [ ] T3 Our runs. needs: T1. Each task 3 times on our product. Evidence: the runner's and checker's lines quoted.
- [ ] T4 Report. needs: T2, T3. Raw per-task results for both, the pre-registered comparison, environment differences, and a runs test on each product's pass and fail sequence. Evidence: the report's commit hash.
- [ ] T5 Independent check. needs: T4. Council with the evals and clean-room items. Evidence: the chairman's list in the Journal; gate exits 0.
- [ ] T6 (human) Signoff. needs: T5. Evidence: the signoff line in the Journal.

## Journal
