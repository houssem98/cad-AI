# L16 FEM

One solver-backed structural analysis that matches a textbook answer. From `docs/roadmap/FREECAD_ROADMAP.md#4.3 Engineering simulation`. Needs L14. Budget in `docs/LOOP_GRAPH.md`; rules in `docs/LOOP_CONVENTIONS.md`.

Target: `docs/roadmap/FREECAD_ROADMAP.md#AI-generated simulation setups must never be presented as validated engineering results without checking:`

Deciding rule, fixed before T2 starts: a rectangular steel cantilever (length, section, load, E and ν written in T1 before any solve) gives a tip deflection within 5 % of F·L³/(3·E·I) and a bending stress at mid-span within 10 % of 6·F·(L/2)/(b·h²) (mid-span, because the stress at a fixed face is singular in a solid mesh) at the finest of three mesh sizes, and the deflection changes by less than 2 % between the two finest; T1 to T3 are ticked; `npm run gate` exits 0; the human's signoff line (T5) is in the Journal.

## Tasks

- [ ] T1 Spike. needs: none. Find whether this FreeCAD install carries a mesher and CalculiX, and run the cantilever headless from FreeCAD's Python. Write the case values in the Journal before the first solve. Evidence: the spike's output and the tool versions quoted. If no solver is present, installing one is an escalation.
- [ ] T2 Job. needs: T1. A FEM job type that records material, loads, constraints, mesh size and quality, solver version, convergence and the analytic comparison, and never reports a result without them. Evidence: a test runs the cantilever at three mesh sizes and asserts the deciding rule; gate exits 0.
- [ ] T3 Screen. needs: T2. The simulation screen shows only FEM job results with their assumptions; the made-up formula is gone if L10 kept it. Evidence: the extended honesty test passes; gate exits 0.
- [ ] T4 Independent check. needs: T3. Council with the geometry, records, specs and states items. Evidence: the chairman's list in the Journal; gate exits 0.
- [ ] T5 (human) Signoff. needs: T4. Evidence: the signoff line in the Journal.

## Journal
