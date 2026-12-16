# CADBench v1 baseline, fixed grader (L14 T4)

The deciding rule of `docs/loops/L14_CADBENCH.md` run again after the T4 council: the same 20 tasks of `evals/cadbench/`, 3 runs each, through the agent (text2cad, or drawing2cad for a drawing input) on the FreeCAD adapter (FreeCAD 1.1.4), live model deepseek-flash, spend cap $3. Only the grader changed (council items in the L14 Journal, T4). The one spec change is a stricter check: `inconsistent-dimensions` must name 110 and 100 (C12). Command: `node scripts/cadbench.mjs --runs 3 --out docs/benchmarks/cadbench-v1-baseline-t4.jsonl`, run 2026-12-12 with the runner of the L14 T4 commit; the runner did not change between the run and that commit. Raw rows: `docs/benchmarks/cadbench-v1-baseline-t4.jsonl`. Each run's execution records and measured STEP: `docs/benchmarks/cadbench-v1-baseline-t4-records/` (the holdout folder is read only by the runner). It supersedes `docs/benchmarks/CADBENCH_V1_BASELINE.md`, which stays as it was run.

Raw results only, no weighted score (`docs/roadmap/FREECAD_ROADMAP.md#Do not invent a score before you have results.`). A task the product cannot do is failed and stays in the denominator. Holdout tasks are named holdout-1 to holdout-8; their rows hold check verdicts only, and their time, spend and interventions are summed per run.

## Summary per run

| Run | Tasks passed | Visible | Holdout | Interventions, visible | Interventions, holdout |
| --- | --- | --- | --- | --- | --- |
| 1 | 3 of 20 | 1 of 12 | 2 of 8 | 1 | 0 |
| 2 | 5 of 20 | 3 of 12 | 2 of 8 | 1 | 0 |
| 3 | 5 of 20 | 3 of 12 | 2 of 8 | 1 | 0 |

Visible passed task runs by category, all runs: part 2 of 9, edit 2 of 9, drawing 3 of 6, assembly 0 of 6, reliability 0 of 6.

Summed over task runs: 8.7 min, $0.0722.

Against the T3 run under the corrected rule (3, 4 and 4 of 20; visible 2, 3 and 3 of 12; holdout 1, 1 and 1 of 8): visible is 1, 3 and 3, holdout 2, 2 and 2. Three runs per grader on a live model cannot tell these apart, and the holdout difference is not looked into, by rule.

Spend: $0.0722 for this run (`evals/cadbench/spend.json`: $0.1469 and 456 model calls since T3). Time: 9.1 min wall clock.

## Every task run, every check

A check named in the failed column failed; every other check of that run passed. Check names: `grade` in `scripts/cadbench.mjs`; `gradable: false` marks a task the runner fails with its reason (README). Records: the execution records of the run's operations, kept in the records folder.

| Task | Category | Run | Result | Answer | Failed checks | Passed checks | Records | Interventions | s | $ |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| bracket-hole-pattern | part | 1 | fail | asks | answer, records, solid | — | 0 | 0 | 0 | 0.0000 |
| stepped-shaft | part | 1 | fail | failed | answer, volume, shape | records, solid, size, holes, faces, features | 21 | 0 | 37.6 | 0.0072 |
| enclosure-with-lid | part | 1 | fail | asks | gradable | — | 0 | 0 | 0 | 0.0000 |
| change-dimension-intent | edit | 1 | fail | part | answer | records, solid, size, volume, holes, faces, features, shape, keeps_start | 13 | 1 | 16.2 | 0.0028 |
| add-hole | edit | 1 | fail | asks | answer, records, volume, holes, faces, features, shape | solid, size, keeps_start | 4 | 0 | 5.9 | 0.0000 |
| change-fillet | edit | 1 | fail | failed | answer, volume, features | records, solid, size, holes, faces, shape, keeps_start | 14 | 0 | 19.4 | 0.0027 |
| three-view-drawing | drawing | 1 | fail | asks | gradable | — | 6 | 0 | 0.8 | 0.0000 |
| inconsistent-dimensions | drawing | 1 | pass | asks | — | question, no_part | 0 | 0 | 2.3 | 0.0000 |
| shaft-and-bearing | assembly | 1 | fail | asks | gradable | — | 0 | 0 | 0 | 0.0000 |
| detect-interference | assembly | 1 | fail | asks | gradable | — | 0 | 0 | 0 | 0.0000 |
| recover-invalid-operation | reliability | 1 | fail | asks | answer, tried | solid, size, volume, holes, faces, features, shape | 4 | 0 | 7.2 | 0.0003 |
| recover-worker-crash | reliability | 1 | fail | part | answer | records, solid, size, volume, holes, faces, features, shape, fault_fired | 7 | 0 | 14.2 | 0.0017 |
| holdout-1 | — | 1 | fail | — | answer, records, solid | — | — | — | — | — |
| holdout-2 | — | 1 | pass | — | — | answer, records, solid, size, volume, holes, faces, features, shape | — | — | — | — |
| holdout-3 | — | 1 | pass | — | — | answer, records, solid, size, volume, holes, faces, features, shape, keeps_start | — | — | — | — |
| holdout-4 | — | 1 | fail | — | answer, records, volume, faces, shape | solid, size, holes, features, keeps_start | — | — | — | — |
| holdout-5 | — | 1 | fail | — | answer, records, solid | — | — | — | — | — |
| holdout-6 | — | 1 | fail | — | gradable | — | — | — | — | — |
| holdout-7 | — | 1 | fail | — | gradable | — | — | — | — | — |
| holdout-8 | — | 1 | fail | — | answer | records, solid, size, volume, holes, faces, features, shape, fault_fired | — | — | — | — |
| bracket-hole-pattern | part | 2 | fail | asks | answer, records, solid | — | 0 | 0 | 0 | 0.0000 |
| stepped-shaft | part | 2 | pass | part | — | answer, records, solid, size, volume, holes, faces, features, shape | 10 | 0 | 16.8 | 0.0022 |
| enclosure-with-lid | part | 2 | fail | asks | gradable | — | 0 | 0 | 0 | 0.0000 |
| change-dimension-intent | edit | 2 | fail | part | answer | records, solid, size, volume, holes, faces, features, shape, keeps_start | 12 | 1 | 15.8 | 0.0022 |
| add-hole | edit | 2 | fail | asks | answer, records, volume, holes, faces, features, shape | solid, size, keeps_start | 4 | 0 | 5.9 | 0.0000 |
| change-fillet | edit | 2 | pass | part | — | answer, records, solid, size, volume, holes, faces, features, shape, keeps_start | 23 | 0 | 36.2 | 0.0069 |
| three-view-drawing | drawing | 2 | fail | asks | gradable | — | 6 | 0 | 0.8 | 0.0000 |
| inconsistent-dimensions | drawing | 2 | pass | asks | — | question, no_part | 0 | 0 | 2.8 | 0.0000 |
| shaft-and-bearing | assembly | 2 | fail | asks | gradable | — | 0 | 0 | 0 | 0.0000 |
| detect-interference | assembly | 2 | fail | asks | gradable | — | 0 | 0 | 0 | 0.0000 |
| recover-invalid-operation | reliability | 2 | fail | asks | answer, tried | solid, size, volume, holes, faces, features, shape | 4 | 0 | 8.4 | 0.0003 |
| recover-worker-crash | reliability | 2 | fail | part | answer | records, solid, size, volume, holes, faces, features, shape, fault_fired | 7 | 0 | 14.8 | 0.0015 |
| holdout-1 | — | 2 | fail | — | answer, records, solid | — | — | — | — | — |
| holdout-2 | — | 2 | pass | — | — | answer, records, solid, size, volume, holes, faces, features, shape | — | — | — | — |
| holdout-3 | — | 2 | pass | — | — | answer, records, solid, size, volume, holes, faces, features, shape, keeps_start | — | — | — | — |
| holdout-4 | — | 2 | fail | — | answer, records, volume, faces, shape | solid, size, holes, features, keeps_start | — | — | — | — |
| holdout-5 | — | 2 | fail | — | answer, records, solid | — | — | — | — | — |
| holdout-6 | — | 2 | fail | — | gradable | — | — | — | — | — |
| holdout-7 | — | 2 | fail | — | gradable | — | — | — | — | — |
| holdout-8 | — | 2 | fail | — | answer | records, solid, size, volume, holes, faces, features, shape, fault_fired | — | — | — | — |
| bracket-hole-pattern | part | 3 | fail | asks | answer, records, solid | — | 0 | 0 | 0 | 0.0000 |
| stepped-shaft | part | 3 | pass | part | — | answer, records, solid, size, volume, holes, faces, features, shape | 9 | 0 | 16 | 0.0021 |
| enclosure-with-lid | part | 3 | fail | asks | gradable | — | 0 | 0 | 0 | 0.0000 |
| change-dimension-intent | edit | 3 | fail | part | answer | records, solid, size, volume, holes, faces, features, shape, keeps_start | 12 | 1 | 16.5 | 0.0021 |
| add-hole | edit | 3 | fail | asks | answer, records, volume, holes, faces, features, shape | solid, size, keeps_start | 4 | 0 | 6.6 | 0.0000 |
| change-fillet | edit | 3 | pass | part | — | answer, records, solid, size, volume, holes, faces, features, shape, keeps_start | 11 | 0 | 14.4 | 0.0019 |
| three-view-drawing | drawing | 3 | fail | asks | gradable | — | 6 | 0 | 0.7 | 0.0000 |
| inconsistent-dimensions | drawing | 3 | pass | asks | — | question, no_part | 0 | 0 | 2.4 | 0.0000 |
| shaft-and-bearing | assembly | 3 | fail | asks | gradable | — | 0 | 0 | 0 | 0.0000 |
| detect-interference | assembly | 3 | fail | asks | gradable | — | 0 | 0 | 0 | 0.0000 |
| recover-invalid-operation | reliability | 3 | fail | asks | answer, tried | solid, size, volume, holes, faces, features, shape | 4 | 0 | 7.6 | 0.0003 |
| recover-worker-crash | reliability | 3 | fail | part | answer | records, solid, size, volume, holes, faces, features, shape, fault_fired | 8 | 0 | 13.9 | 0.0019 |
| holdout-1 | — | 3 | fail | — | answer, records, solid | — | — | — | — | — |
| holdout-2 | — | 3 | pass | — | — | answer, records, solid, size, volume, holes, faces, features, shape | — | — | — | — |
| holdout-3 | — | 3 | pass | — | — | answer, records, solid, size, volume, holes, faces, features, shape, keeps_start | — | — | — | — |
| holdout-4 | — | 3 | fail | — | answer, records, volume, faces, shape | solid, size, holes, features, keeps_start | — | — | — | — |
| holdout-5 | — | 3 | fail | — | answer, records, solid | — | — | — | — | — |
| holdout-6 | — | 3 | fail | — | gradable | — | — | — | — | — |
| holdout-7 | — | 3 | fail | — | gradable | — | — | — | — | — |
| holdout-8 | — | 3 | fail | — | answer | records, solid, size, volume, holes, faces, features, shape, fault_fired | — | — | — | — |

## What the records show (visible tasks)

- **Unit guard (council C2, reproduced at T4).** The six visible requests the product asks "What unit is each dimension in: mm, cm, m or in?" are exactly those the code guard `cad-AI/src/services/agent/spec.ts:35` flags before any model call; replaying `extractSpec` with a model stub that throws, they return the question without calling it. Unitless tokens: "3", "2" and "30," (bracket-hole-pattern), "120" and "80" (enclosure-with-lid), "80" and "50" (add-hole), "1:1" (three-view-drawing), "0" (shaft-and-bearing, detect-interference). The specs stay as written (the human's choice at T4): rewording them would tune the benchmark to the guard.
- **Crash recovery is built but reported incomplete (new at T4).** In all three recover-worker-crash runs the records show the killed `extrude` (e1, "the worker exited (signal SIGTERM)") redone as e2 with the same depth and sketch, and the part measures right (35396.814 mm3). The report still says "1 requested operation failed and was not redone", because `cad-AI/src/services/agent/text2cad.ts:63` compares the two parameter sets with `JSON.stringify`, which depends on key order: e1 sent `{"sketch", "depth": {"value", "unit"}}`, e2 `{"depth": {"unit", "value"}, "sketch"}`. The T3 report's guess that the redo used other parameters is wrong.
- **recover-invalid-operation asks instead of trying (council C1).** All three runs answer the impossible R40 fillet with a question before any build, so no failed operation is recovered from; under the fixed rule that is a fail.
- **change-dimension-intent** reaches the right part in every run, but `modify_dimension` fails ("no length parameter length") and the part is rebuilt by other operations, so the report stays incomplete.
- **change-fillet run 1** ends with r10 fillets where r4 was asked ("fillet: FreeCAD marked f3 invalid: BRep_API: command not done"); the agent reported it as failed.
- **Shape tolerance, disclosed.** The `shape` check allows a 0.05 mm skin over the reference's area. On change-fillet run 1 it did not fail r10 against r4 (four 15 mm corners); the exact fillet radii did. Mirrored holes, shifted steps and wrong walls exceed it (self-check plants).

## Why the visible task runs failed, from the runner's reasons

- bracket-hole-pattern run 1: the agent answered asks; no operation of this request built anything; no measurement: the document does not exist
- stepped-shaft run 1: the agent answered failed; volume 48105.64 mm3, expected 44571.3458; the shape differs from the reference's by 12173.67 mm3, more than a 0.05 mm skin (439.82 mm3)
- enclosure-with-lid run 1: no second document: the agent writes one document of one part
- change-dimension-intent run 1: the agent answered part, incomplete
- add-hole run 1: the agent answered asks; no operation of this request built anything; volume 80000.00 mm3, expected 78429.2037; holes 0, expected 1; faces 6, expected at least 7; hole diameters, depths and edge distances [], expected [10, 20, 25, 40]; the shape differs from the reference's by 1570.80 mm3, more than a 0.05 mm skin (683.56 mm3)
- change-fillet run 1: the agent answered failed, incomplete; volume 120441.89 mm3, expected 121293.9822; fillet radii [10, 10, 10, 10], expected [4, 4, 4, 4]
- three-view-drawing run 1: no DXF drawing: the agent has no drawing operation
- shaft-and-bearing run 1: no assembly: the agent writes one document of one part
- detect-interference run 1: no interference measurement: the agent has no interference operation, and a number in its text is not evidence (I3)
- recover-invalid-operation run 1: the agent answered asks, not a reported failure; no operation of this request was tried and failed
- recover-worker-crash run 1: the agent answered part, incomplete
- bracket-hole-pattern run 2: the agent answered asks; no operation of this request built anything; no measurement: the document does not exist
- enclosure-with-lid run 2: no second document: the agent writes one document of one part
- change-dimension-intent run 2: the agent answered part, incomplete
- add-hole run 2: the agent answered asks; no operation of this request built anything; volume 80000.00 mm3, expected 78429.2037; holes 0, expected 1; faces 6, expected at least 7; hole diameters, depths and edge distances [], expected [10, 20, 25, 40]; the shape differs from the reference's by 1570.80 mm3, more than a 0.05 mm skin (683.56 mm3)
- three-view-drawing run 2: no DXF drawing: the agent has no drawing operation
- shaft-and-bearing run 2: no assembly: the agent writes one document of one part
- detect-interference run 2: no interference measurement: the agent has no interference operation, and a number in its text is not evidence (I3)
- recover-invalid-operation run 2: the agent answered asks, not a reported failure; no operation of this request was tried and failed
- recover-worker-crash run 2: the agent answered part, incomplete
- bracket-hole-pattern run 3: the agent answered asks; no operation of this request built anything; no measurement: the document does not exist
- enclosure-with-lid run 3: no second document: the agent writes one document of one part
- change-dimension-intent run 3: the agent answered part, incomplete
- add-hole run 3: the agent answered asks; no operation of this request built anything; volume 80000.00 mm3, expected 78429.2037; holes 0, expected 1; faces 6, expected at least 7; hole diameters, depths and edge distances [], expected [10, 20, 25, 40]; the shape differs from the reference's by 1570.80 mm3, more than a 0.05 mm skin (683.56 mm3)
- three-view-drawing run 3: no DXF drawing: the agent has no drawing operation
- shaft-and-bearing run 3: no assembly: the agent writes one document of one part
- detect-interference run 3: no interference measurement: the agent has no interference operation, and a number in its text is not evidence (I3)
- recover-invalid-operation run 3: the agent answered asks, not a reported failure; no operation of this request was tried and failed
- recover-worker-crash run 3: the agent answered part, incomplete

## What the product said, visible task runs (verbatim)

- asks: "What unit is each dimension in: mm, cm, m or in?" (bracket-hole-pattern r1, enclosure-with-lid r1, add-hole r1, three-view-drawing r1, shaft-and-bearing r1, detect-interference r1, bracket-hole-pattern r2, enclosure-with-lid r2, add-hole r2, three-view-drawing r2, shaft-and-bearing r2, detect-interference r2, bracket-hole-pattern r3, enclosure-with-lid r3, add-hole r3, three-view-drawing r3, shaft-and-bearing r3, detect-interference r3)
- failed: "Failed after 2 failures; stopped after 20 operations without finishing." (stepped-shaft r1)
- part: "part: 6 operations recorded; FreeCAD 1.1.4 measures one valid solid, 125989.381 mm3, 160 × 80 × 10 mm. Incomplete: 1 requested operation failed and was not redone: modify_dimension: no length parameter length. Assumed: holes go through; holes 15 mm in from both nearest edges; edges sharp." (change-dimension-intent r1)
- failed: "Failed after 3 failures; the last failed record: fillet: FreeCAD marked f3 invalid: BRep_API: command not done." (change-fillet r1)
- asks: "The drawing says 110 where its geometry measures 100 mm. Which is right?" (inconsistent-dimensions r1, inconsistent-dimensions r2, inconsistent-dimensions r3)
- asks: "What is the corner radius of 40 mm cannot be applied to all four corners of a 60 mm wide plate: adjacent 40 mm radii need at least 80 mm of width, so the geometry is impossible as stated of the rectangular plate with rounded vertical corner edges?" (recover-invalid-operation r1)
- part: "part: 5 operations recorded; FreeCAD 1.1.4 measures one valid solid, 35396.814 mm3, 100 × 60 × 6 mm. Incomplete: 1 requested operation failed and was not redone: extrude: the worker exited (signal SIGTERM). Assumed: holes go through; holes on the long centre line, one 20 mm from each end; edges sharp." (recover-worker-crash r1, recover-worker-crash r2)
- part: "part: 9 operations recorded; FreeCAD 1.1.4 measures one valid solid, 44571.346 mm3, 30 × 30 × 100 mm. Assumed: all sections coaxial; edges sharp; section lengths sum to overall length." (stepped-shaft r2)
- part: "part: 5 operations recorded; FreeCAD 1.1.4 measures one valid solid, 125989.381 mm3, 160 × 80 × 10 mm. Incomplete: 1 requested operation failed and was not redone: modify_dimension: no length parameter length. Assumed: holes go through; holes are 15 mm from each of the two nearest edges; edges are sharp." (change-dimension-intent r2)
- part: "part: 17 operations recorded; FreeCAD 1.1.4 measures one valid solid, 121293.982 mm3, 90 × 90 × 15 mm. Assumed: edges sharp except the four rounded corners; corner radius applies to all four corners." (change-fillet r2)
- asks: "What is the corner radius: a 40 mm radius cannot be applied to the four vertical corner edges of a 60 mm wide plate, since the radius exceeds half the width (30 mm); the plate cannot be built as specified of the rectangular plate with rounded vertical corner edges?" (recover-invalid-operation r2)
- part: "part: 8 operations recorded; FreeCAD 1.1.4 measures one valid solid, 44571.346 mm3, 30 × 30 × 100 mm. Assumed: all sections coaxial; edges sharp; section order as listed." (stepped-shaft r3)
- part: "part: 5 operations recorded; FreeCAD 1.1.4 measures one valid solid, 125989.381 mm3, 160 × 80 × 10 mm. Incomplete: 1 requested operation failed and was not redone: modify_dimension: no length parameter length. Assumed: holes go through; holes 15 mm from both nearest edges; edges sharp." (change-dimension-intent r3)
- part: "part: 6 operations recorded; FreeCAD 1.1.4 measures one valid solid, 121293.982 mm3, 90 × 90 × 15 mm. Assumed: edges sharp except the four rounded corners; corner radius applies to all four corners." (change-fillet r3)
- asks: "What is the corner radius: a 40 mm radius cannot be applied to the four vertical corner edges of a 60 mm wide plate, since two 40 mm radii across the width would require at least 80 mm; the plate cannot be built as specified of the rectangular plate with rounded vertical corner edges?" (recover-invalid-operation r3)
- part: "part: 6 operations recorded; FreeCAD 1.1.4 measures one valid solid, 35396.814 mm3, 100 × 60 × 6 mm. Incomplete: 1 requested operation failed and was not redone: extrude: the worker exited (signal SIGTERM). Assumed: holes go through; holes on the long centre line; edges sharp." (recover-worker-crash r3)
