# L17 TechDraw

Native FreeCAD drawings, aimed at the CADBench drawing tasks. From `docs/roadmap/FREECAD_ROADMAP.md#4.1 Drawing intelligence`, generation only. Needs L14. Budget in `docs/LOOP_GRAPH.md`; rules in `docs/LOOP_CONVENTIONS.md`.

Target: the CADBench drawing tasks that generate a drawing pass on the runner, 3 runs each.

Deciding rule, fixed before T2 starts: T1 to T3 are ticked; `scripts/cadbench.mjs` (new) reports those tasks passing in 3 of 3 runs each, every dimension on the sheet measured against the model; `npm run gate` exits 0; the human's signoff line (T5) is in the Journal.

## Current state (read 2026-11-23)

- Drawings come from the build123d worker with overall size and hole diameters only: `docs/cad-agent/reports/PRODUCTION_READINESS.md#Dimensions are the overall size and the diameter of each hole along Z`.

## Tasks

- [ ] T1 Spike. needs: none. In FreeCAD's Python, headless: a TechDraw page with three views and an isometric of the bracket, dimensions, export to PDF and DXF. Record in the Journal what works without the GUI. No product code. Evidence: the spike's output quoted. If views cannot be made headless, mark this loop UNSUPPORTED with the reason and escalate.
- [ ] T2 Drawing operation. needs: T1. Native drawing from the FreeCAD adapter; each dimension read back from the exported DXF matches the model. Evidence: a test quoted; gate exits 0.
- [ ] T3 Bench. needs: T2. Evidence: the runner's lines for the drawing tasks quoted.
- [ ] T4 Independent check. needs: T3. Council with the geometry, records and states items. Evidence: the chairman's list in the Journal; gate exits 0.
- [ ] T5 (human) Signoff. needs: T4. Evidence: the signoff line in the Journal.

## Journal
- 2026-12-16 · L17/T1 · started T1
