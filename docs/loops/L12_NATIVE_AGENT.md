# L12 Native agent

The agent on the FreeCAD adapter, with recovery. Stage 3 of `docs/roadmap/FREECAD_ROADMAP.md#Stage 3 — Autonomous execution reliability`, cut to what the milestone needs. Needs L11. Budget in `docs/LOOP_GRAPH.md`; rules in `docs/LOOP_CONVENTIONS.md`.

Target: `docs/roadmap/FREECAD_ROADMAP.md#MechForge autonomously creates a parametric bracket in FreeCAD, inspects its native feature tree, recovers from an intentional failure, saves and reopens the document, exports STEP, and passes all independent acceptance checks.`

Deciding rule, fixed before T1 starts: T1 to T5 are ticked; the live holdout of `scripts/eval-text2cad.mjs` run on the FreeCAD adapter meets the same rule L5 set for the kernel (12 of 15), run once, unmodified, inside the spend cap from L10 T1(d); `npm run gate` exits 0; the human's signoff line (T7) is in the Journal.

## Current state (read 2026-11-23)

- The server starts one executor on the kernel: `cad-AI/server.ts#workerArgs: ['--adapter', 'kernel']`.

## Tasks

- [x] T0 Re-verify. needs: none. Gate green with L11's FreeCAD tests in it. Evidence: summary lines quoted, exit 0.
- [ ] T1 Adapter choice. needs: T0. The server picks the adapter and its interpreter from configuration, kernel by default; each record names its adapter and the CAD application's version. Evidence: a route test runs one recorded request on the FreeCAD worker and its record says freecad with a version; gate exits 0.
- [ ] T2 Replays. needs: T1. Every recorded model response the gate replays on the kernel also replays on the FreeCAD adapter; a case that fails there is a finding, never a tolerance change. Evidence: the replay count on both adapters quoted; gate exits 0.
- [ ] T3 Planted failure. needs: T1. A request whose first plan carries a fillet FreeCAD cannot build: the failed feature is recorded with FreeCAD's error, the agent replans within the existing replan limit, and the document holds no duplicate feature after the retry (feature tree compared). Evidence: the test quoted; gate exits 0.
- [ ] T4 Crash. needs: T1. Kill the FreeCAD worker during an operation: the operation ends worker_crashed, the document comes back from its `.FCStd` checkpoint, and its inspection equals the one before the operation. Evidence: the test quoted; gate exits 0.
- [ ] T5 Live holdout. needs: T2, T3, T4. Run `scripts/eval-text2cad.mjs` on its holdout with the live model and the FreeCAD adapter, once. Evidence: the runner's verdict line and the spend quoted.
- [ ] T6 Independent check. needs: T5. Council with the geometry, operations, records, specs and evals items. Evidence: the chairman's list in the Journal, each item reproduced or rejected; gate exits 0.
- [ ] T7 (human) Signoff. needs: T6. The human types the bracket request in the app with the FreeCAD adapter and opens the result in FreeCAD. Evidence: the signoff line in the Journal.

## Journal

- 2026-11-24 · L12/T0 · started T0
- 2026-11-24 · L12/T0 · passed · gate green · commit cad-AI 6712036 · gate run 1 (FREECAD_PYTHON set, 1.84 GB RAM free) exited 1: "Test Files  1 failed | 22 passed (23)", "Tests  1 failed | 159 passed (160)", the failure `toolLoop.test.ts > sends every tool call through the operation schema` with "no recorded response ...0614a5ac64f44279.json"; that test alone gave "Tests  1 passed | 7 skipped (8)", so a load flake whose diverging message the error did not name. The 23rd file was a finding: `release/win-unpacked/resources/app/src/components/inspector/RecordInspector.test.tsx`, because `cad-AI/package.json#"!src/**/*.test.ts",` packed L11 T12's new `.test.tsx` into the installer and vitest then ran the stale copy. Failing first: a new smoke assertion on the pre-fix installer gave "Error: a test file ships in the installer (L12 T0)" with "RecordInspector.test.tsx" received. Fixed in `cad-AI/package.json#"!src/**/*.test.tsx",` and `cad-AI/package.json#--exclude \"release/**\"`; the replay miss now names the last message (`cad-AI/src/services/model/modelClient.ts#after: ${`), its test tightened to `cad-AI/src/services/model/modelClient.test.ts#after: hi$`, which gate-guard notes as "1 assertion(s) rewritten at equal or greater strength". Run 2 stopped at typecheck ("TS2339: Property 'content' does not exist on type 'object'"), fixed by a cast. Run 3 (2.39 GB free) exited 0: "gate-guard: clean · HEAD..working tree", "Test Files  22 passed (22)", "Tests  159 passed (159)", "bracket: FreeCAD 36314.533 mm3, reopened 36314.533 mm3, kernel on FreeCAD's STEP 36314.533 mm3, oracle 36314.533 mm3", "Tests  2 passed (2)", "110 passed in 62.37s", "step2cad: 16 of 16 cases pass (13 to rebuild, 3 unsupported)", "drawing2cad self-check: 49 of 49 cases as expected, 200 of 200 planted faults caught", "52 passed (5.2m)", smoke "1 passed (3.3m)"; the rebuilt `release/win-unpacked/resources/app/src` holds 0 test files · Direction: goal unchanged, the agent on FreeCAD with recovery; a replay that differs on FreeCAD is now diagnosable for T2 · Next: T1
