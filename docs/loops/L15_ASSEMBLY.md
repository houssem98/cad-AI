# L15 Assembly

Native FreeCAD assemblies, aimed at the CADBench assembly tasks. From `docs/roadmap/FREECAD_ROADMAP.md#4.2 Assembly intelligence`. Needs L14. Budget in `docs/LOOP_GRAPH.md`; rules in `docs/LOOP_CONVENTIONS.md`.

Target: the 3 CADBench assembly tasks pass on the runner, 3 runs each.

Deciding rule, fixed before T2 starts: T1 to T3 are ticked; `scripts/cadbench.mjs` (new) reports the assembly tasks passing in 3 of 3 runs each, holdout included; `npm run gate` exits 0; the human's signoff line (T5) is in the Journal.

## Current state (read 2026-11-23)

- Assemblies are a build123d worker function with one mate kind: `docs/cad-agent/reports/PRODUCTION_READINESS.md#A worker function with one mate kind (face to face)`.

## Tasks

- [ ] T1 Spike. needs: none. In FreeCAD's Python, headless: create an assembly of two bracket parts, add one fixed and one revolute joint, solve, read placements, check interference. Record in the Journal what works and what needs the GUI. No product code. Evidence: the spike's output quoted. If the workbench cannot run headless, mark this loop UNSUPPORTED with the reason and escalate.
- [ ] T2 Operations. needs: T1. The fewest new operation kinds the assembly tasks need, each with a failing schema test first and a contract case. Evidence: `check_adapter` and the gate exit 0.
- [ ] T3 Bench. needs: T2. Evidence: the runner's lines for the assembly tasks quoted.
- [ ] T4 Independent check. needs: T3. Council with the geometry, operations and adapters items. Evidence: the chairman's list in the Journal; gate exits 0.
- [ ] T5 (human) Signoff. needs: T4. Evidence: the signoff line in the Journal.

## Journal
