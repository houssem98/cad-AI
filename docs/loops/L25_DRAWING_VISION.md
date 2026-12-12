# L25 Drawing vision

PDF and raster drawings, and hand sketches, into parts. From `docs/roadmap/FREECAD_ROADMAP.md#| Drawing understanding | Partial | General drawing intelligence | P1 |`. Needs L17. Budget in `docs/LOOP_GRAPH.md`; rules in `docs/LOOP_CONVENTIONS.md`.

Target: a PDF or photographed mechanical drawing becomes a part whose every stated dimension the inspection confirms, and a drawing that leaves a dimension open is asked about, never guessed.

Deciding rule, fixed before T2 starts: T0 to T5 are ticked; `scripts/eval-drawing-vision.mjs` (new) passes its holdout in 12 of 15 cases in each of 3 runs, a case passing only when every dimension on the drawing is measured on the built part within 0.01 mm and nothing missing was invented; every planted fault in its self-check (a wrong dimension, a missing view, an inconsistent pair of views) is caught; spend stays inside the cap set at T0; `npm run gate` exits 0; the human's signoff line (T7) is in the Journal.

## Current state (read 2026-12-12)

- Only DXF in our own convention is read: `docs/cad-agent/reports/PRODUCTION_READINESS.md#Images and PDFs are refused as unsupported: L7 T2 reads DXF only`.
- The reference takes PNG, JPEG and PDF: `docs/cad-agent/research/PRODUCT_FEATURE_MATRIX.md#| 7 | Drawing-to-CAD |`.

## Tasks

- [ ] T0 (human) Model and cap. needs: none. The vision model, its spend cap, and any PDF library (I9: a new service or dependency needs the human). Evidence: the human's decision line in the Journal.
- [ ] T1 PDF vectors. needs: T0. A vector PDF drawing read into the same drawing record the DXF reader makes; dimensions read from the text and lines, cross-checked between views. Evidence: the test quoted; gate exits 0.
- [ ] T2 Raster. needs: T1. A PNG, JPEG or scanned PDF read through the vision model into that record; each dimension carries the region it came from; views that disagree are reported, not resolved by a guess. Evidence: the test on recorded responses quoted; gate exits 0.
- [ ] T3 Sketch to part. needs: T2. A hand sketch photo becomes a proposed part; every dimension it lacks is asked. Evidence: the test on recorded responses quoted; gate exits 0.
- [ ] T4 Self-check. needs: T3. `scripts/eval-drawing-vision.mjs` (new) with --self-check in the gate and planted faults. Evidence: the self-check line quoted; gate exits 0.
- [ ] T5 Holdout. needs: T4. Run the holdout with the live model, 3 runs. Evidence: the runner's verdict lines and the spend quoted.
- [ ] T6 Independent check. needs: T5. Council with the geometry, specs, evals and AI items. Evidence: the chairman's list in the Journal; gate exits 0.
- [ ] T7 (human) Signoff. needs: T6. The human uploads a PDF drawing of their own and a phone photo of a sketch. Evidence: the signoff line in the Journal.

## Journal
