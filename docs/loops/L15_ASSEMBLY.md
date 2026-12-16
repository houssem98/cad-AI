# L15 Assembly

Native FreeCAD assemblies, aimed at the CADBench assembly tasks. From `docs/roadmap/FREECAD_ROADMAP.md#4.2 Assembly intelligence`. Needs L14. Budget in `docs/LOOP_GRAPH.md`; rules in `docs/LOOP_CONVENTIONS.md`.

Target: the 3 CADBench assembly tasks pass on the runner, 3 runs each.

Deciding rule, fixed before T2 starts: T1 to T3 are ticked; `scripts/cadbench.mjs` (new) reports the assembly tasks passing in 3 of 3 runs each, holdout included; `npm run gate` exits 0; the human's signoff line (T5) is in the Journal.

## Current state (read 2026-11-23)

- Assemblies are a build123d worker function with one mate kind: `docs/cad-agent/reports/PRODUCTION_READINESS.md#A worker function with one mate kind (face to face)`.

## Tasks

- [x] T1 Spike. needs: none. In FreeCAD's Python, headless: create an assembly of two bracket parts, add one fixed and one revolute joint, solve, read placements, check interference. Record in the Journal what works and what needs the GUI. No product code. Evidence: the spike's output quoted. If the workbench cannot run headless, mark this loop UNSUPPORTED with the reason and escalate.
- [ ] T2 Operations. needs: T1. The fewest new operation kinds the assembly tasks need, each with a failing schema test first and a contract case. Evidence: `check_adapter` and the gate exit 0.
- [ ] T3 Bench. needs: T2. Evidence: the runner's lines for the assembly tasks quoted.
- [ ] T4 Independent check. needs: T3. Council with the geometry, operations and adapters items. Evidence: the chairman's list in the Journal; gate exits 0.
- [ ] T5 (human) Signoff. needs: T4. Evidence: the signoff line in the Journal.

## Journal
- 2026-12-16 · L15/T1 · started T1
- 2026-12-16 · L15/T1 · passed · gate green · commit see git log · Spike in FreeCAD 1.1.4's own Python, headless ("FreeCAD 1.1.4 GuiUp 0"), no product code: two L brackets (60 × 40 × 6 base, 6 × 40 × 50 upright, 10 mm hole) in an `Assembly::AssemblyObject` with a joint group. Works headless: "OK   import JointObject", "OK   GroundedJoint(BracketA)", "OK   Joint(Revolute)", "OK   setJointConnectors (solves)", "OK   solve(): 0"; bracket B moved from x = 100 onto A, placements read back. A joint referenced on the hole face and one of its vertices turns about that vertex: at 90° B's base went to (0, -15, 55), off the hole axis. Referenced on the hole's circular edge (edge as both elements), it turns about the hole axis: "B hole centre Vector (6.000000000000001, 19.999999999999993, 30.00000000000002)" at 90° and the same at 180°. The angle is driven by `Offset2`; setting `Angle = 45` changed nothing (B stayed at 180°). Interference is not a workbench feature; the placed shapes' common volume measures it: "interference after solve mm3 24488.761102" (B wholly on A, the whole bracket's volume), "interference 9128.761" turned, and a pin seated in the hole by a fixed joint "pin-A interference 0.0". "OK   solve() with 3 parts: 0", "OK   export STEP: 22815", "OK   re-import STEP (solids, volume, sum of parts): (3, 52119.115, 52119.115)", "OK   save FCStd: saved". Nothing tried needed the GUI. Not tried: parts linked from other documents (`App::Link`), BOM, exploded views (L31). Gate: first run red at the installed-app smoke ("electronApplication.evaluate: Target page, context or browser has been closed"), red again alone. Cause found: the one-click installer starts the app through explorer as it finishes (a `cad-AI.exe` with no flags, parent `explorer.exe`, at the install's second), and that copy holds the single-instance lock, so the test's own launch quits with exit 0; the L14 T0 entry's "most likely low memory" was this race. Fix in cad-AI a9f854e, test only, no assertion removed: `cad-AI/installed/smoke.e2e.ts` stops that copy and asserts it stopped (two fixes to the fix: PowerShell exits 1 when `Get-Process` finds nothing, and on children already gone). Smoke alone "1 passed (3.4m)"; gate "gate-guard: clean · HEAD..working tree", "Tests  168 passed (168)", "Tests  15 passed (15)", "114 passed in 56.15s", "cadbench self-check: 8 of 8 honest attempts pass, 60 of 60 planted faults fail their own check, 7 of 7 min_faces tight, 1 of 1 fault runs recover, 6 of 6 starts and inputs build, 4 tasks not gradable", "52 passed (3.6m)", "1 passed (2.8m)", "EXIT=0". Spend $0; tick 1 of 12. · Direction: unchanged; native assemblies on FreeCAD are feasible headless, so the loop is not UNSUPPORTED. T3 also needs the unit guard to accept "z = 0", which asks before any build on both visible assembly tasks · Next: T2
