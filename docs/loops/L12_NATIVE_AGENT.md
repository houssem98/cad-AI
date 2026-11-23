# L12 Native agent

The agent on the FreeCAD adapter, with recovery. Stage 3 of `docs/roadmap/FREECAD_ROADMAP.md#Stage 3 — Autonomous execution reliability`, cut to what the milestone needs. Needs L11. Budget in `docs/LOOP_GRAPH.md`; rules in `docs/LOOP_CONVENTIONS.md`.

Target: `docs/roadmap/FREECAD_ROADMAP.md#MechForge autonomously creates a parametric bracket in FreeCAD, inspects its native feature tree, recovers from an intentional failure, saves and reopens the document, exports STEP, and passes all independent acceptance checks.`

Deciding rule, fixed before T1 starts: T1 to T5 are ticked; the live holdout of `scripts/eval-text2cad.mjs` run on the FreeCAD adapter meets the same rule L5 set for the kernel (12 of 15), run once, unmodified, inside the spend cap from L10 T1(d); `npm run gate` exits 0; the human's signoff line (T7) is in the Journal.

## Current state (read 2026-11-23)

- The server starts one executor on the kernel: `cad-AI/server.ts#workerArgs: ['--adapter', 'kernel']`.

## Tasks

- [ ] T0 Re-verify. needs: none. Gate green with L11's FreeCAD tests in it. Evidence: summary lines quoted, exit 0.
- [ ] T1 Adapter choice. needs: T0. The server picks the adapter and its interpreter from configuration, kernel by default; each record names its adapter and the CAD application's version. Evidence: a route test runs one recorded request on the FreeCAD worker and its record says freecad with a version; gate exits 0.
- [ ] T2 Replays. needs: T1. Every recorded model response the gate replays on the kernel also replays on the FreeCAD adapter; a case that fails there is a finding, never a tolerance change. Evidence: the replay count on both adapters quoted; gate exits 0.
- [ ] T3 Planted failure. needs: T1. A request whose first plan carries a fillet FreeCAD cannot build: the failed feature is recorded with FreeCAD's error, the agent replans within the existing replan limit, and the document holds no duplicate feature after the retry (feature tree compared). Evidence: the test quoted; gate exits 0.
- [ ] T4 Crash. needs: T1. Kill the FreeCAD worker during an operation: the operation ends worker_crashed, the document comes back from its `.FCStd` checkpoint, and its inspection equals the one before the operation. Evidence: the test quoted; gate exits 0.
- [ ] T5 Live holdout. needs: T2, T3, T4. Run `scripts/eval-text2cad.mjs` on its holdout with the live model and the FreeCAD adapter, once. Evidence: the runner's verdict line and the spend quoted.
- [ ] T6 Independent check. needs: T5. Council with the geometry, operations, records, specs and evals items. Evidence: the chairman's list in the Journal, each item reproduced or rejected; gate exits 0.
- [ ] T7 (human) Signoff. needs: T6. The human types the bracket request in the app with the FreeCAD adapter and opens the result in FreeCAD. Evidence: the signoff line in the Journal.

## Journal
