# L20 Tree editing

Rename, reorder, suppress and delete features, and name files and parts to a convention, with every reference kept. From `docs/roadmap/FREECAD_ROADMAP.md#2.3 Feature-tree reasoning`. Needs L13. Budget in `docs/LOOP_GRAPH.md`; rules in `docs/LOOP_CONVENTIONS.md`.

Target: the agent edits a part's feature tree as an engineer would, and a change that would break a later feature is refused before it lands.

Deciding rule, fixed before T2 starts: T1 to T5 are ticked; each edit kind passes a two-adapter test in which the solid after the edit matches its analytic oracle and every later feature stays valid; a delete always asks for approval; a reorder or delete that breaks a dependent fails typed and restores the checkpoint; `npm run gate` exits 0; the human's signoff line (T7) is in the Journal.

## Current state (read 2026-12-12)

- The tree is read only: `docs/cad-agent/reports/PRODUCTION_READINESS.md#the schema has no operation to rename, reorder, suppress or delete a feature`.
- The reference renames features from their geometry: `docs/cad-agent/research/PRODUCT_FEATURE_MATRIX.md#| 3 | Feature tree |`.

## Tasks

- [ ] T1 Operations. needs: none. Rename, reorder, suppress, unsuppress and delete as operation kinds, with a failing schema test first; delete is consequential and needs approval. Evidence: the schema test and the approval test quoted; gate exits 0.
- [ ] T2 Adapters. needs: T1. Both adapters run them; a suppressed feature leaves the solid as if it were absent. Evidence: the two-adapter test quoted; gate exits 0.
- [ ] T3 References. needs: T2. A rename or reorder keeps every later feature valid; a delete or reorder that would break a dependent fails typed, names the dependent, and restores the checkpoint. Evidence: the tests quoted; gate exits 0.
- [ ] T4 Naming convention. needs: T2. Features, documents and exports named from a user pattern (for example a part-number prefix), each rename recorded. Evidence: the test quoted; gate exits 0.
- [ ] T5 Agent tools. needs: T3, T4. The agent proposes names from each feature's geometry ("4x M6 clearance holes"). Evidence: recorded replays quoted; gate exits 0.
- [ ] T6 Independent check. needs: T5. Council with the geometry, operations and records items. Evidence: the chairman's list in the Journal; gate exits 0.
- [ ] T7 (human) Signoff. needs: T6. Evidence: the signoff line in the Journal.

## Journal
