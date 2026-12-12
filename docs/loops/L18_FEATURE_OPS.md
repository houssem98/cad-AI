# L18 Feature ops

The operation kinds the CADBench part and editing tasks need, built on the kernel and FreeCAD alike, so that every later CAD host ports one contract. From `docs/roadmap/FREECAD_ROADMAP.md#2.1 Typed CAD IR`. Needs L14. Budget in `docs/LOOP_GRAPH.md`; rules in `docs/LOOP_CONVENTIONS.md`.

Target: sketch arcs and slots, revolve, linear and circular pattern, mirror, shell, loft, sweep, and counterbore, countersink and thread-marked holes each build the same solid on both adapters, and the CADBench tasks that need them pass.

Deciding rule, fixed before T2 starts: T2 to T8 are ticked; each new operation kind passes a two-adapter test in which the kernel and FreeCAD agree (volume within 1e-6 relative, bounding box within 1e-6 mm, equal solid, face and edge counts) and every FreeCAD sketch it makes has zero degrees of freedom; `scripts/cadbench.mjs` (new) reports every part-creation and editing task that names one of these operations passing in 3 of 3 runs, holdout included; the text-to-CAD holdout still meets 12 of 15; `npm run gate` exits 0; the human's signoff line (T10) is in the Journal.

## Current state (read 2026-12-12)

- The schema has 14 operation kinds, none of them a revolve, pattern, mirror, shell, loft or sweep: `cad-AI/schema/cad-operation.schema.json#"sketch_polyline", "extrude", "cut", "hole", "fillet", "chamfer", "modify_dimension"`.
- Sketches sit on the three principal planes only: `cad-AI/schema/cad-operation.schema.json#"plane": { "enum": ["front", "top", "right"] }`.
- CADBench tasks that need these kinds: `docs/roadmap/FREECAD_ROADMAP.md#- Mounting plate with slots`, `docs/roadmap/FREECAD_ROADMAP.md#- Shaft with stepped diameters`, `docs/roadmap/FREECAD_ROADMAP.md#- Modify a pattern`.
- A new host adapter meets the same contract: `cad-AI/worker/adapter_contract.py#def check_adapter`.

## Tasks

- [ ] T1 Order. needs: none. Rank the kinds by the CADBench tasks each unblocks, from L14's report, and write the order and the task each serves here. No product code. Evidence: the ranked list in the Journal.
- [ ] T2 Arcs and slots. needs: T1. Arc segments in polyline sketches and a round-ended slot sketch, with a failing schema test first. Evidence: the two-adapter test quoted; gate exits 0.
- [ ] T3 Revolve. needs: T1. A sketch revolved about a sketch axis, full or partial angle. Evidence: the two-adapter test quoted against the analytic volume; gate exits 0.
- [ ] T4 Pattern and mirror. needs: T1. Linear and circular patterns and a mirror of named features; a changed count or spacing rebuilds (`docs/roadmap/FREECAD_ROADMAP.md#- Modify a pattern`). Evidence: the two-adapter test quoted; gate exits 0.
- [ ] T5 Shell, loft and sweep. needs: T1. Shell with named open faces; a loft between two sketches; a sweep along a polyline path. Any the kernel cannot match is UNSUPPORTED on that adapter with a typed result (I12). Evidence: the two-adapter test quoted; gate exits 0.
- [ ] T6 Hole kinds. needs: T1. Counterbore, countersink and a thread marking (nominal size recorded, no modelled thread). Evidence: the two-adapter test quoted; gate exits 0.
- [ ] T7 Agent tools. needs: T2, T3, T4, T5, T6. The agent's tools offer the new kinds through the operation schema; a request missing a dimension one of them needs is asked, never guessed. Evidence: recorded replays on both adapters quoted; gate exits 0.
- [ ] T8 Bench. needs: T7. Rerun the CADBench part and editing tasks. Evidence: the runner's lines quoted.
- [ ] T9 Independent check. needs: T8. Council with the geometry, operations, specs, evals and adapters items. Evidence: the chairman's list in the Journal, each item reproduced or rejected; gate exits 0.
- [ ] T10 (human) Signoff. needs: T9. The human asks for a slotted plate and a stepped shaft in the app and opens both in FreeCAD. Evidence: the signoff line in the Journal.

## Journal
