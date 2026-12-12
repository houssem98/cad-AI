# L14 CADBench

A fixed benchmark on the FreeCAD adapter, measured before any breadth is added. From `docs/roadmap/FREECAD_ROADMAP.md#Benchmark v1 — 20 mechanical CAD tasks`. Needs L12 and L13. Budget in `docs/LOOP_GRAPH.md`; rules in `docs/LOOP_CONVENTIONS.md`.

Target: `docs/roadmap/FREECAD_ROADMAP.md#Do not invent a score before you have results.`

Deciding rule, fixed before T2 starts: T1 to T3 are ticked; the baseline is every task run 3 times with the live model inside the L10 T1(d) cap, reported as raw per-run pass or fail per check, with no weighted score; a task the adapter cannot do counts as failed and stays in the denominator; `npm run gate` exits 0; the human's signoff line (T5) is in the Journal.

## Rules for this loop

- The 20 tasks keep the input's mix: 5 part creation, 5 editing, 4 drawing, 3 assembly, 3 reliability. Drawing and assembly tasks are expected to fail today; that is the measurement L15 and L17 aim at.
- Each task has a written spec with every dimension, and an analytic or hand-computed check. No dimension is left for the model to guess (`docs/roadmap/FREECAD_ROADMAP.md#Do not automatically invent missing dimensions.`).
- Half the tasks per category, rounded down, are a holdout that only the runner reads.
- Comparison with the reference product: BLOCKED on SolidWorks (L9 T0); not run, not estimated.

## Tasks

- [x] T0 Re-verify. needs: none. Evidence: gate summary lines quoted, exit 0.
- [ ] T1 Specs. needs: T0. The 20 task specs and their checks in a folder only the runner reads for the holdout half. Evidence: the file list and a hash of the holdout folder in the Journal.
- [ ] T2 Runner. needs: T1. `scripts/cadbench.mjs` (new): runs each task n times through the agent on the FreeCAD adapter; checks each artifact with the kernel worker and the spec; writes raw per-run results; a --self-check plants a wrong volume, a missing hole and a fake success and must catch all three. Evidence: self-check output quoted; the gate runs the self-check and exits 0.
- [ ] T3 Baseline. needs: T2. One run of the deciding rule. Write the raw table, the spend and the time to `docs/benchmarks/CADBENCH_V1_BASELINE.md` (new). Evidence: the runner's summary line quoted.
- [ ] T4 Independent check. needs: T3. Council with the evals, geometry and records items. Evidence: the chairman's list in the Journal, each item reproduced or rejected; gate exits 0.
- [ ] T5 (human) Signoff. needs: T4. Evidence: the signoff line in the Journal.

## Journal

- 2026-12-12 · L14/T0 · started T0
- 2026-12-12 · L14/T0 · passed · gate green · commit outer see git log · The first run was red only at the installed-app smoke test: the app quit at launch ("electronApplication.evaluate: Target page, context or browser has been closed") with 1.14 GB of RAM free; run alone on unchanged code it passed twice ("1 passed (3.4m)", "1 passed (2.2m)"), so it is recorded as most likely low memory, unproven and not fixed. The rerun at 3.76 GB free: "graph-lint: clean", "gate-guard: clean · HEAD..working tree", "Tests  168 passed (168)", "Tests  15 passed (15)", "114 passed in 42.67s", "step2cad: 16 of 16 cases pass (13 to rebuild, 3 unsupported)", "drawing2cad self-check: 49 of 49 cases as expected, 200 of 200 planted faults caught", "52 passed (2.9m)", "1 passed (2.2m)", "EXIT=0". Spend $0 (no model calls); tick 1 of 12. · Direction: unchanged; measure the FreeCAD adapter before adding breadth · Next: T1
