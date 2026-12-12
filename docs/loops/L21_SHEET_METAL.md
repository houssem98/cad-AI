# L21 Sheet metal

Sheet-metal parts: base flange, bends, unfold and a flat-pattern DXF. The reference's homepage shows a sheet-metal toolbar in its CAD host (read 2026-12-12). Needs L18. Budget in `docs/LOOP_GRAPH.md`; rules in `docs/LOOP_CONVENTIONS.md`.

Target: a bent bracket built from a request unfolds to a flat pattern whose length matches the bend-allowance formula.

Deciding rule, fixed before T2 starts: T0 to T4 are ticked; five sheet-metal parts each build in FreeCAD, unfold, and give a flat length within 0.01 mm of the bend-allowance formula for their thickness, radius and K-factor; the kernel returns a typed unsupported result for each sheet-metal kind (I12); `npm run gate` exits 0; the human's signoff line (T6) is in the Journal.

## Current state (read 2026-12-12)

- No operation kind makes a bend or a flange: `cad-AI/schema/cad-operation.schema.json#"sketch_polyline", "extrude", "cut", "hole", "fillet", "chamfer", "modify_dimension"`.

## Tasks

- [ ] T0 (human) Install. needs: none. FreeCAD's sheet-metal add-on is not bundled; installing it is the human's decision (escalation: installing software). Evidence: the human's decision line in the Journal.
- [ ] T1 Spike. needs: T0. In FreeCAD's Python, headless: base flange, one bend, unfold, flat-pattern DXF. Record what needs the GUI. No product code. Evidence: the spike's output quoted. If the add-on cannot run headless, mark this loop UNSUPPORTED with the reason and escalate.
- [ ] T2 Operations. needs: T1. The fewest new kinds the five parts need, each with a failing schema test first and a contract case; the kernel answers each as unsupported. Evidence: `check_adapter` and the gate exit 0.
- [ ] T3 Flat pattern. needs: T2. Unfold and a DXF export whose outline length meets the bend-allowance oracle. Evidence: the test quoted; gate exits 0.
- [ ] T4 Bench. needs: T3. The five parts from requests through the agent. Evidence: the runner's lines quoted.
- [ ] T5 Independent check. needs: T4. Council with the geometry, operations and adapters items. Evidence: the chairman's list in the Journal; gate exits 0.
- [ ] T6 (human) Signoff. needs: T5. Evidence: the signoff line in the Journal.

## Journal
