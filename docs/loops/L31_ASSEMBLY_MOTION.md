# L31 Assembly motion

Exploded views, motion studies, parts designed in the context of an assembly, and fasteners. From `docs/roadmap/FREECAD_ROADMAP.md#4.2 Assembly intelligence`. Needs L15. Budget in `docs/LOOP_GRAPH.md`; rules in `docs/LOOP_CONVENTIONS.md`.

Target: the agent designs a part against an open assembly and mates it, explodes the assembly, and drives a joint through its range while checking for collisions.

Deciding rule, fixed before T2 starts: T1 to T5 are ticked; an in-context part's mated faces touch within 1e-6 mm; an exploded view returns every part to its original placement when collapsed; a motion study over a joint's range reports the first collision angle of a planted interference within 0.5 degrees and none on a clean assembly; the CADBench task `docs/roadmap/FREECAD_ROADMAP.md#- Assemble plate and fasteners` passes in 3 of 3 runs; `npm run gate` exits 0; the human's signoff line (T7) is in the Journal.

## Current state (read 2026-12-12)

- `docs/cad-agent/reports/PRODUCTION_READINESS.md#the Assembly Intelligence view is MOCKED`.
- The reference's assembly features: `docs/cad-agent/research/PRODUCT_FEATURE_MATRIX.md#| 6 | Assembly intelligence |`.

## Tasks

- [ ] T1 Spike. needs: none. In FreeCAD's Python, headless: drive a revolute joint through its range and check interference at each step. No product code. Evidence: the spike's output quoted.
- [ ] T2 In context. needs: T1. A new part sketched on an assembly face, built, and mated to it. Evidence: the test quoted; gate exits 0.
- [ ] T3 Exploded view. needs: T1. Explode along mate directions and collapse back, recorded. Evidence: the test quoted; gate exits 0.
- [ ] T4 Motion. needs: T1. A joint swept through its range with a collision report. Evidence: the planted-interference test quoted; gate exits 0.
- [ ] T5 Fasteners. needs: T2. ISO bolts, nuts and washers made parametrically by our own operations (no add-on), placed in holes and mated. Evidence: the CADBench fastener task's runner lines quoted.
- [ ] T6 Independent check. needs: T3, T4, T5. Council with the geometry, operations and adapters items. Evidence: the chairman's list in the Journal; gate exits 0.
- [ ] T7 (human) Signoff. needs: T6. Evidence: the signoff line in the Journal.

## Journal
