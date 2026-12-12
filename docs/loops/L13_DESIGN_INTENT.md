# L13 Design intent

Editing native models without breaking them. Stage 2 of `docs/roadmap/FREECAD_ROADMAP.md#Stage 2 — Mechanical CAD intelligence`, cut to its gate. Needs L11. Budget in `docs/LOOP_GRAPH.md`; rules in `docs/LOOP_CONVENTIONS.md`.

Target: `docs/roadmap/FREECAD_ROADMAP.md#- 30 parameter-change tests.`

Deciding rule, fixed before T2 starts: T1 to T4 are ticked; all 30 parameter-change cases written in T1 pass unmodified; `npm run gate` exits 0; the human's signoff line (T6) is in the Journal.

## Tasks

- [x] T0 Re-verify. needs: none. Evidence: gate summary lines quoted, exit 0.
- [ ] T1 Cases. needs: T0. Write 30 parameter changes on the L11 bracket (each parameter across its valid range, plus edges of the range), each with its analytic volume and bounding box, before any adapter change in this loop. Evidence: the case file committed and its hash in the Journal.
- [ ] T2 Parameter suite. needs: T1. Each case: modify_dimension on the native model, recompute, inspect; no rebuild from scratch; the feature count is unchanged. Evidence: 30 of 30 quoted; gate exits 0.
- [ ] T3 Edge stability. needs: T2. After a change that renumbers edges, the fillet still sits on the same geometric edges (checked by position, not index). Evidence: the test quoted, with the case that renumbers; gate exits 0.
- [ ] T4 Broken reference. needs: T2. Deleting a sketch a feature depends on returns a typed failure naming every feature that broke, read from the L11 T7 dependency tree, and the document is restored. Evidence: the test quoted; gate exits 0.
- [ ] T5 Independent check. needs: T3, T4. Council with the geometry, operations and records items. Evidence: the chairman's list in the Journal, each item reproduced or rejected; gate exits 0.
- [ ] T6 (human) Signoff. needs: T5. Evidence: the signoff line in the Journal.

## Journal

- 2026-12-12 · L13/T0 · started T0
- 2026-12-12 · L13/T0 · passed · gate green · commit cad-AI 6358d84; outer see git log · The re-verify found the gate red twice on code unchanged since L12, and fixed both causes failing-first. Spend $0 (no model calls); tick 1 of 12.
  - Run 1, red: 3 suites (`cad-AI/src/services/agent/drawing2cad.test.ts`, `cad-AI/src/services/automation/routes.test.ts`, `cad-AI/src/services/automation/workflows.test.ts`) failed "Hook timed out in 10000ms" in a `beforeAll` that starts the kernel. Reproduced alone; `python -c "import build123d"` took 12.5 to 15.8 s at 1.1 to 1.7 GB free RAM. The repo already had the answer for the same start, `cad-AI/src/services/agent/drawingRoutes.test.ts#on a loaded machine that took over the 10 s default (L10 T6)`; the 3 hooks now take 120 s the same way. A harness limit, not an assertion: no test grades start-up time.
  - Run 2, red: `FAIL plate_holes: no rebuilt STEP: null` in step2cad. The job's own records showed the import failed `{"code":"timeout","message":"no answer within 30000 ms"}` with engine null: the kernel's cold start passed 30 s under load. The handler returned `cad-AI/src/services/jobs/handlers.ts#return { verified: false, result: null, error: imported.error };`, but the executor never put the error on the outcome, so the job engine fell back to `cad-AI/src/services/jobs/jobWorker.ts#the job finished, but its output did not pass verification`: every failed STEP job named the wrong cause (records: an error swallowed). Failing check first, `cad-AI/src/services/jobs/step2cadJob.test.ts#the job carries the failed operation's own code, not the engine's verification_failed fallback`: "expected 'verification_failed' to be 'kernel_error'". Fix at the source, `cad-AI/src/services/cad/executor.ts#...(f.error ? { error: f.error } : {})`, which every caller of `Outcome.error` reads.
  - Run 3, exit 0 (free RAM 4.9 GB after the human closed Chrome and the idle L12 T7 server, which held about 0.66 of a core, was stopped): "graph-lint: clean"; "readiness-lint: ... 0 problem(s)"; "clean-room-lint: clean"; "gate-guard: clean · HEAD..working tree"; "bundle-scan: 6 files, 3599470 bytes, 1 key variable value(s) set, 0 key(s) found"; vitest "Tests  161 passed (161)"; FreeCAD "Tests  13 passed (13)"; pytest "113 passed in 46.96s"; "improvement: 25 of 25 cases build their reference, pass every check, and catch every planted fault"; "holdout: 15 of 15 cases ..."; "step2cad: 16 of 16 cases pass (13 to rebuild, 3 unsupported)"; "holdout: 12 of 12 as expected, 0 honest misses, 0 false passes"; "drawing2cad self-check: 49 of 49 cases as expected, 200 of 200 planted faults caught"; e2e "52 passed (2.9m)"; smoke "1 passed (2.2m)"; EXIT=0.
  - Open, not fixed here: a request timeout restarts a worker that is still starting (`cad-AI/src/services/cad/cadWorker.ts#const stop = (code: WorkerError['code'], message: string) => { end(); this.restart(); reject(new WorkerError(code, message)); };`), so on a loaded machine whose cold start passes 30 s every request pays the start again and none is answered. For T5's council (operations: a timeout).
  - Direction: still the goal; T0 is plumbing, and the second fix makes failures name their real cause, which T4's typed broken-reference failure will rely on. · Next: T1 Cases.
