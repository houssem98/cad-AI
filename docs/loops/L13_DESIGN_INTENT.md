# L13 Design intent

Editing native models without breaking them. Stage 2 of `docs/roadmap/FREECAD_ROADMAP.md#Stage 2 — Mechanical CAD intelligence`, cut to its gate. Needs L11. Budget in `docs/LOOP_GRAPH.md`; rules in `docs/LOOP_CONVENTIONS.md`.

Target: `docs/roadmap/FREECAD_ROADMAP.md#- 30 parameter-change tests.`

Deciding rule, fixed before T2 starts: T1 to T4 are ticked; all 30 parameter-change cases written in T1 pass unmodified; `npm run gate` exits 0; the human's signoff line (T6) is in the Journal.

## Tasks

- [ ] T0 Re-verify. needs: none. Evidence: gate summary lines quoted, exit 0.
- [ ] T1 Cases. needs: T0. Write 30 parameter changes on the L11 bracket (each parameter across its valid range, plus edges of the range), each with its analytic volume and bounding box, before any adapter change in this loop. Evidence: the case file committed and its hash in the Journal.
- [ ] T2 Parameter suite. needs: T1. Each case: modify_dimension on the native model, recompute, inspect; no rebuild from scratch; the feature count is unchanged. Evidence: 30 of 30 quoted; gate exits 0.
- [ ] T3 Edge stability. needs: T2. After a change that renumbers edges, the fillet still sits on the same geometric edges (checked by position, not index). Evidence: the test quoted, with the case that renumbers; gate exits 0.
- [ ] T4 Broken reference. needs: T2. Deleting a sketch a feature depends on returns a typed failure naming every feature that broke, read from the L11 T7 dependency tree, and the document is restored. Evidence: the test quoted; gate exits 0.
- [ ] T5 Independent check. needs: T3, T4. Council with the geometry, operations and records items. Evidence: the chairman's list in the Journal, each item reproduced or rejected; gate exits 0.
- [ ] T6 (human) Signoff. needs: T5. Evidence: the signoff line in the Journal.

## Journal
