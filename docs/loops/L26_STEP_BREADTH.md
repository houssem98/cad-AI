# L26 STEP breadth

STEP-to-CAD beyond prismatic parts, and on FreeCAD. From `docs/roadmap/FREECAD_ROADMAP.md#| STEP reconstruction | Partial | Broader editable reconstruction | P1 |`. Needs L18. Budget in `docs/LOOP_GRAPH.md`; rules in `docs/LOOP_CONVENTIONS.md`.

Target: a supplier STEP with slots, fillets, chamfers, hole patterns or a tilted placement rebuilds as an editable feature tree whose solid matches the import.

Deciding rule, fixed before T2 starts: T1 to T6 are ticked; `scripts/eval-step2cad.mjs` passes every case, the new ones included, under its unchanged acceptance rule (volume, bounding box and symmetric difference); a new holdout of 15 parts passes in 12 of 15 cases on both adapters; `npm run gate` exits 0; the human's signoff line (T8) is in the Journal.

## Current state (read 2026-12-12)

- Prismatic parts only: `docs/cad-agent/reports/PRODUCTION_READINESS.md#prismatic parts only; freeform surfaces, slots with round ends and parts tilted off the principal axes are unsupported`.
- STEP jobs never reach FreeCAD: `cad-AI/src/services/jobs/handlers.ts#STEP-to-CAD stays on the kernel`.
- The reference rebuilds a supplier STEP as a native part: `docs/cad-agent/research/PRODUCT_FEATURE_MATRIX.md#| 5 | STEP-to-CAD |`.

## Tasks

- [ ] T1 FreeCAD jobs. needs: none. STEP-to-CAD jobs run on the configured adapter, FreeCAD included. Evidence: the job test on FreeCAD quoted; gate exits 0.
- [ ] T2 Slots and arcs. needs: T1. Sections with arcs become L18's arc and slot sketches. Evidence: new eval cases passing quoted; gate exits 0.
- [ ] T3 Fillets and chamfers. needs: T1. Blends and bevels are recognised and rebuilt as fillet and chamfer features on named edges. Evidence: new eval cases passing quoted; gate exits 0.
- [ ] T4 Holes and patterns. needs: T2. Hole kinds (counterbore, countersink) and repeated features recognised as L18's hole kinds and patterns. Evidence: new eval cases passing quoted; gate exits 0.
- [ ] T5 Tilted parts. needs: T1. A part off the principal axes is aligned first, and the alignment is recorded. Evidence: new eval cases passing quoted; gate exits 0.
- [ ] T6 Holdout. needs: T3, T4, T5. 15 new parts, read only by the runner, on both adapters. Evidence: the runner's verdict lines quoted.
- [ ] T7 Independent check. needs: T6. Council with the geometry, evals and jobs items. Evidence: the chairman's list in the Journal; gate exits 0.
- [ ] T8 (human) Signoff. needs: T7. The human imports a STEP of their own. Evidence: the signoff line in the Journal.

## Journal
