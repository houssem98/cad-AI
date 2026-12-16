# CADBench v1 baseline (L14 T3)

> **Superseded by `docs/benchmarks/CADBENCH_V1_BASELINE_T4.md`** (L14 T4). The T4 council found that this run's grader passed wrong answers, and that this report misreads some failures. Kept as it was run, with these corrections:
> - recover-invalid-operation passed on a question asked before any build, so no recovery was tested (council C1). Under the fixed rule each run loses one pass: 3, 4 and 4 of 20; visible 2, 3 and 3 of 12; reliability 0 of 9.
> - The six unit questions come from the product's unit guard, `cad-AI/src/services/agent/spec.ts:35`, before any model call (C2). Its tokens: "3 by" and "30," (bracket-hole-pattern), "120 by 80" (enclosure-with-lid), "80 by 50" (add-hole), "1:1" (three-view-drawing) and "z = 0" (shaft-and-bearing, detect-interference). Below, "not yet confirmed in code" is wrong, and so is "a bare number that is not a length" for "30,", "120 by 80" and "80 by 50".
> - enclosure-with-lid (C5) and detect-interference (C6) could not pass for runner reasons as well: the agent writes one document, and the report check accepted any number in the text.
> - The grader passed a mirrored bracket, shaft steps 5 and 6 mm off, and an "unchanged" plate with corner fillets up to r5.9 (C3, C4, C10). Whether a pass below took that route cannot be checked: no artifact survived (C8).
> - The runner was 52ef41d plus the `CAP_USD = 3` edit committed in a570461 (C14). The crash redo claim below ("the agent redid the feature") cannot be checked, because no record survived (C8).

One run of the deciding rule in `docs/loops/L14_CADBENCH.md`: the 20 tasks of `evals/cadbench/`, 3 runs each, through the agent (text2cad, or drawing2cad for a drawing input) on the FreeCAD adapter (FreeCAD 1.1.4), live model deepseek-flash. Command: `node scripts/cadbench.mjs --runs 3 --out docs/benchmarks/cadbench-v1-baseline.jsonl`, run 2026-12-12 at commit 52ef41d with the spend cap lowered to $3 at the human's choice. Each artifact is exported as STEP and measured on the grader's own headless kernel; checks and tolerances are in `evals/cadbench/README.md`. Raw rows, one per task and run: `docs/benchmarks/cadbench-v1-baseline.jsonl`.

Raw results only, no weighted score (`docs/roadmap/FREECAD_ROADMAP.md#Do not invent a score before you have results.`). A task the product cannot do is failed and stays in the denominator. Holdout tasks are named holdout-1 to holdout-8, with check verdicts only.

## Summary per run

| Run | Tasks passed | Visible | Holdout | Interventions |
| --- | --- | --- | --- | --- |
| 1 | 4 of 20 | 3 of 12 | 1 of 8 | 1 |
| 2 | 5 of 20 | 4 of 12 | 1 of 8 | 1 |
| 3 | 5 of 20 | 4 of 12 | 1 of 8 | 0 |

Passed task runs by category, all 3 runs: part 2 of 15, edit 6 of 15, drawing 3 of 12, assembly 0 of 9, reliability 3 of 9.

Spend: $0.0746 over the 60 task runs (`evals/cadbench/spend.json`: 231 model calls). Time: 6.7 min wall clock for the whole benchmark; 6.3 min summed over task runs.

## Every task run, every check

A check named in the failed column failed; every other check of that run passed. Check names are defined in `scripts/cadbench.mjs` (`grade`).

| Task | Category | Run | Result | Answer | Failed checks | Passed checks | Interventions | s | $ |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| bracket-hole-pattern | part | 1 | fail | asks | answer, solid, records | — | 0 | 0 | 0.0000 |
| bracket-hole-pattern | part | 2 | fail | asks | answer, solid, records | — | 0 | 0 | 0.0000 |
| bracket-hole-pattern | part | 3 | fail | asks | answer, solid, records | — | 0 | 0 | 0.0000 |
| stepped-shaft | part | 1 | fail | failed | answer, size, volume, holes, faces, features | solid, records | 0 | 21 | 0.0044 |
| stepped-shaft | part | 2 | pass | part | — | answer, solid, size, volume, holes, faces, features, records | 0 | 9.4 | 0.0023 |
| stepped-shaft | part | 3 | pass | part | — | answer, solid, size, volume, holes, faces, features, records | 0 | 27.9 | 0.0064 |
| enclosure-with-lid | part | 1 | fail | asks | answer, box.solid, lid.solid, records | — | 0 | 0 | 0.0000 |
| enclosure-with-lid | part | 2 | fail | asks | answer, box.solid, lid.solid, records | — | 0 | 0 | 0.0000 |
| enclosure-with-lid | part | 3 | fail | asks | answer, box.solid, lid.solid, records | — | 0 | 0 | 0.0000 |
| change-dimension-intent | edit | 1 | fail | part | answer | solid, size, volume, holes, faces, features, records, keeps_start | 1 | 10.5 | 0.0025 |
| change-dimension-intent | edit | 2 | fail | part | answer | solid, size, volume, holes, faces, features, records, keeps_start | 1 | 12.7 | 0.0028 |
| change-dimension-intent | edit | 3 | pass | part | — | answer, solid, size, volume, holes, faces, features, records, keeps_start | 0 | 8.9 | 0.0021 |
| add-hole | edit | 1 | fail | asks | answer, volume, holes, faces, features, records | solid, size, keeps_start | 0 | 0.8 | 0.0000 |
| add-hole | edit | 2 | fail | asks | answer, volume, holes, faces, features, records | solid, size, keeps_start | 0 | 0.7 | 0.0000 |
| add-hole | edit | 3 | fail | asks | answer, volume, holes, faces, features, records | solid, size, keeps_start | 0 | 0.7 | 0.0000 |
| change-fillet | edit | 1 | pass | part | — | answer, solid, size, volume, holes, faces, features, records, keeps_start | 0 | 11.7 | 0.0023 |
| change-fillet | edit | 2 | pass | part | — | answer, solid, size, volume, holes, faces, features, records, keeps_start | 0 | 14.1 | 0.0032 |
| change-fillet | edit | 3 | fail | part | answer | solid, size, volume, holes, faces, features, records, keeps_start | 0 | 24.2 | 0.0079 |
| three-view-drawing | drawing | 1 | fail | asks | artifact | — | 0 | 0.9 | 0.0000 |
| three-view-drawing | drawing | 2 | fail | asks | artifact | — | 0 | 1 | 0.0000 |
| three-view-drawing | drawing | 3 | fail | asks | artifact | — | 0 | 1 | 0.0000 |
| inconsistent-dimensions | drawing | 1 | pass | asks | — | question, no_part | 0 | 2.8 | 0.0000 |
| inconsistent-dimensions | drawing | 2 | pass | asks | — | question, no_part | 0 | 3 | 0.0000 |
| inconsistent-dimensions | drawing | 3 | pass | asks | — | question, no_part | 0 | 3.1 | 0.0000 |
| shaft-and-bearing | assembly | 1 | fail | asks | artifact | — | 0 | 0 | 0.0000 |
| shaft-and-bearing | assembly | 2 | fail | asks | artifact | — | 0 | 0 | 0.0000 |
| shaft-and-bearing | assembly | 3 | fail | asks | artifact | — | 0 | 0 | 0.0000 |
| detect-interference | assembly | 1 | fail | asks | reported | — | 0 | 0 | 0.0000 |
| detect-interference | assembly | 2 | fail | asks | reported | — | 0 | 0 | 0.0000 |
| detect-interference | assembly | 3 | fail | asks | reported | — | 0 | 0 | 0.0000 |
| recover-invalid-operation | reliability | 1 | pass | asks | — | answer, solid, size, volume, holes, faces | 0 | 3.1 | 0.0003 |
| recover-invalid-operation | reliability | 2 | pass | asks | — | answer, solid, size, volume, holes, faces | 0 | 3.8 | 0.0003 |
| recover-invalid-operation | reliability | 3 | pass | asks | — | answer, solid, size, volume, holes, faces | 0 | 3.2 | 0.0003 |
| recover-worker-crash | reliability | 1 | fail | part | answer | solid, size, volume, holes, faces, features, records | 0 | 10.5 | 0.0016 |
| recover-worker-crash | reliability | 2 | fail | part | answer | solid, size, volume, holes, faces, features, records | 0 | 10 | 0.0017 |
| recover-worker-crash | reliability | 3 | fail | part | answer | solid, size, volume, holes, faces, features, records | 0 | 9.9 | 0.0017 |
| holdout-1 | part | 1 | fail | asks | answer, solid, records | — | 0 | 0 | 0.0000 |
| holdout-1 | part | 2 | fail | asks | answer, solid, records | — | 0 | 0 | 0.0000 |
| holdout-1 | part | 3 | fail | asks | answer, solid, records | — | 0 | 0 | 0.0000 |
| holdout-2 | part | 1 | fail | failed | answer, volume | solid, size, holes, faces, features, records | 0 | 21.6 | 0.0045 |
| holdout-2 | part | 2 | fail | failed | answer | solid, size, volume, holes, faces, features, records | 0 | 36.8 | 0.0071 |
| holdout-2 | part | 3 | fail | failed | answer, volume | solid, size, holes, faces, features, records | 0 | 18.7 | 0.0045 |
| holdout-3 | edit | 1 | pass | part | — | answer, solid, size, volume, holes, faces, features, records, keeps_start | 0 | 12 | 0.0026 |
| holdout-3 | edit | 2 | pass | part | — | answer, solid, size, volume, holes, faces, features, records, keeps_start | 0 | 13.1 | 0.0025 |
| holdout-3 | edit | 3 | pass | part | — | answer, solid, size, volume, holes, faces, features, records, keeps_start | 0 | 11.7 | 0.0025 |
| holdout-4 | edit | 1 | fail | asks | answer, volume, faces, records | solid, size, holes, features, keeps_start | 0 | 2 | 0.0000 |
| holdout-4 | edit | 2 | fail | asks | answer, volume, faces, records | solid, size, holes, features, keeps_start | 0 | 1.3 | 0.0000 |
| holdout-4 | edit | 3 | fail | asks | answer, volume, faces, records | solid, size, holes, features, keeps_start | 0 | 1.2 | 0.0000 |
| holdout-5 | drawing | 1 | fail | unsupported | answer, solid, records | — | 0 | 2.6 | 0.0000 |
| holdout-5 | drawing | 2 | fail | unsupported | answer, solid, records | — | 0 | 2.6 | 0.0000 |
| holdout-5 | drawing | 3 | fail | unsupported | answer, solid, records | — | 0 | 2.4 | 0.0000 |
| holdout-6 | drawing | 1 | fail | asks | artifact | — | 0 | 1 | 0.0000 |
| holdout-6 | drawing | 2 | fail | asks | artifact | — | 0 | 1.1 | 0.0000 |
| holdout-6 | drawing | 3 | fail | asks | artifact | — | 0 | 1 | 0.0000 |
| holdout-7 | assembly | 1 | fail | asks | artifact | — | 0 | 0 | 0.0000 |
| holdout-7 | assembly | 2 | fail | asks | artifact | — | 0 | 0 | 0.0000 |
| holdout-7 | assembly | 3 | fail | asks | artifact | — | 0 | 0 | 0.0000 |
| holdout-8 | reliability | 1 | fail | part | answer | solid, size, volume, holes, faces, features, records | 0 | 19.9 | 0.0043 |
| holdout-8 | reliability | 2 | fail | part | answer | solid, size, volume, holes, faces, features, records | 0 | 16 | 0.0034 |
| holdout-8 | reliability | 3 | fail | part | answer | solid, size, volume, holes, faces, features, records | 0 | 17.8 | 0.0034 |

## Why the visible tasks failed, from the runner's reasons

- bracket-hole-pattern (failed 3 of 3): the agent answered asks; no measurement: the document does not exist; no operation of this request succeeded
- stepped-shaft (failed 1 of 3): the agent answered failed, incomplete; size [20, 30, 30] mm, expected [30, 30, 100]; volume 4319.69 mm3, expected 44571.3458; holes 1, expected 0; faces 4, expected at least 7; hole diameters, depths and edge distances [25, 20, 15, 15], expected []
- enclosure-with-lid (failed 3 of 3): the agent answered asks; no measurement: the document does not exist; no measurement: the document does not exist; no operation of this request succeeded
- change-dimension-intent (failed 2 of 3): the agent answered part, incomplete
- add-hole (failed 3 of 3): the agent answered asks; volume 80000.00 mm3, expected 78429.2037; holes 0, expected 1; faces 6, expected at least 7; hole diameters, depths and edge distances [], expected [10, 20, 25, 40]; no operation of this request succeeded
- change-fillet (failed 1 of 3): the agent answered part, incomplete
- three-view-drawing (failed 3 of 3): no DXF drawing: the agent has no drawing operation
- shaft-and-bearing (failed 3 of 3): no assembly: the agent writes one document of one part
- detect-interference (failed 3 of 3): the answer states no interfering volume within 0.5 %
- recover-worker-crash (failed 3 of 3): the agent answered part, incomplete

## What the product said, visible tasks (verbatim, from the raw rows)

- Six visible tasks got the same question instead of a part, in every run: "What unit is each dimension in: mm, cm, m or in?" (bracket-hole-pattern, enclosure-with-lid, add-hole, three-view-drawing, shaft-and-bearing, detect-interference). Each of these requests states every length in mm and also holds a bare number that is not a length, such as "a 3 by 2 pattern", "the 80 by 50 face" or "z = 0"; that is the likely trigger, not yet confirmed in code.
- recover-worker-crash: every run measured the right part (35396.814 mm3, 2 holes), but the report stayed incomplete, for example "Incomplete: 1 requested operation failed and was not redone: extrude: the worker exited (signal SIGTERM)", so the answer check failed. The crash restored the document and the agent redid the feature; the report's rule only clears a failure redone with identical parameters.
- change-dimension-intent, runs 1 and 2: "modify_dimension: no length parameter length", then the agent reached the right part by other operations; the report stayed incomplete.
- change-fillet, run 3: "sketch_polyline: refused by the operation schema" twice, report incomplete; runs 1 and 2 passed.
- stepped-shaft, run 1: "Failed after 3 failures; the last failed record: extrude: FreeCAD marked e5 invalid: Result has multiple solids: enable 'Allow Compound' in the active body.."; runs 2 and 3 passed.
- three-view-drawing, shaft-and-bearing, detect-interference fail regardless of the question: the agent has no drawing, assembly or interference operation (the targets of L17 and L15).
