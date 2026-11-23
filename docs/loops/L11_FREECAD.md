# L11 FreeCAD

Stage 1 of `docs/roadmap/FREECAD_ROADMAP.md#Stage 1 — FreeCAD native execution`: a FreeCAD adapter behind the existing contract, and the bracket built end to end without a model. Needs L10. Budget in `docs/LOOP_GRAPH.md`; rules in `docs/LOOP_CONVENTIONS.md`; reasoning in `docs/roadmap/FREECAD_PROGRAM.md#Architecture decision`.

Target: `docs/roadmap/FREECAD_ROADMAP.md#You cannot advance until the bracket workflow passes at least 20 consecutive automated runs on your supported FreeCAD environment.`

Deciding rule, fixed before T1 starts: T1 to T11 are ticked; `check_adapter` returns no problem for the FreeCAD adapter; the bracket test passes against the analytic oracle below; the repeat run shows 20 of 20 passing runs and every planted fault failed; `npm run gate` exits 0; the human's signoff line (T13) is in the Journal.

## Fixed bracket (pre-registered 2026-11-23; never edited after T9 starts)

- Base plate 80 x 50 x 6 mm (X, Y, Z), corner at the origin. Flange 6 x 50 x 44 mm on top of the base at X 0 to 6, so the part is 80 x 50 x 50 mm.
- Four through holes, diameter 6.6 mm, in the base at (20, 12.5), (20, 37.5), (60, 12.5), (60, 37.5).
- Fillet radius 5 mm on the two vertical edges of the base at X = 80.
- Material aluminium_6061.
- Oracle: volume = 80·50·6 + 6·50·44 − 4·π·3.3²·6 − 2·(5² − π·5²/4)·6 = 36314.53 mm³, relative tolerance 1e-4; bounding box 80 x 50 x 50 mm within 1e-3 mm; one solid; 4 cylindrical through holes of diameter 6.6 mm.

## Current state (read 2026-11-23)

- FreeCAD is not installed on this machine; Python here is 3.12 with build123d 0.13.0. FreeCAD's Windows build bundles Python 3.11, so its worker runs under that interpreter through `cad-AI/src/services/cad/cadWorker.ts#process.env.CAD_PYTHON ?? 'python'`.
- The kernel adapter claims every operation (`cad-AI/worker/adapter_kernel.py#"operations": {t: "supported" for t in TYPES}}`); no adapter implements `cad-AI/worker/adapter.py#def inspect_feature_tree(self, op): raise NotImplementedError`.

## Tasks

- [x] T0 (human) Install. needs: none. FreeCAD 1.1.x per L10 T1(c). Evidence: the decision line and the output of FreeCAD's bundled Python running `import FreeCAD; print(FreeCAD.Version())`, with that interpreter's full path, in the Journal.
- [ ] T1 Probe. needs: T0. `--adapter freecad` in `cad-AI/worker/main.py`; `cad-AI/worker/adapter_freecad.py` (new) whose health reports FreeCAD's version and whose manifest claims nothing yet; `cad-AI/worker/test_freecad_adapter.py` (new) drives the real worker over stdio through a small proxy adapter and runs `check_adapter` on it. The FreeCAD interpreter path comes from one environment variable; the test fails, never skips, when it is unset. Record in the Journal which FreeCAD Python calls the later tasks rely on, each checked in this interpreter. Evidence: pytest output quoted; the gate now runs it and exits 0.
- [ ] T2 Sketch and pad. needs: T1. new_part, sketch_rectangle, sketch_circle, sketch_polyline as Sketcher sketches inside a PartDesign Body, extrude as a Pad, inspect from the shape (valid, volume, bounding box, counts). Evidence: `check_adapter` passes with these claimed and the rest unsupported; gate exits 0.
- [ ] T3 Cut and hole. needs: T2. cut and hole as native PartDesign features. Evidence: as T2.
- [ ] T4 Edges and dimensions. needs: T3. fillet, chamfer, modify_dimension, with edge references resolved by the adapter, not by FreeCAD's edge numbering alone. Evidence: as T2.
- [ ] T5 Material and exchange. needs: T4. assign_material, export to STEP and BREP, import; the export result carries a re-import measurement. Evidence: `check_adapter` returns no problem with every contract case claimed or honestly unsupported; gate exits 0.
- [ ] T6 Native save and reopen. needs: T5. save_checkpoint writes `.FCStd`; load_checkpoint reopens and recomputes. Add `fcstd` to the export formats with a failing schema test first. Evidence: a test builds, saves, closes, reopens, recomputes and gets an identical inspection; gate exits 0.
- [ ] T7 Feature tree. needs: T5. inspect_feature_tree returns each feature's name, type and the features it depends on, read from the document's objects, and the executor's document view shows it. Evidence: a test asserts the bracket's tree and its dependency edges; gate exits 0.
- [ ] T8 Sketch constraints. needs: T2. Each sketch reports its constraint count and remaining degrees of freedom from FreeCAD's solver; the adapter's sketches come out fully constrained. Evidence: a test asserts zero degrees of freedom on every sketch the adapter makes, and a non-zero count on a planted under-constrained sketch; gate exits 0.
- [ ] T9 Bracket. needs: T6, T7, T8. `cad-AI/src/services/cad/freecadBracket.test.ts` (new): the fixed bracket through the executor with the FreeCAD worker (a fixed operation list, no model), checked against the oracle above; FCStd save, close, reopen, recompute, inspect; STEP export re-imported and measured by the kernel worker as a second witness. Evidence: test output quoted with both witnesses' volumes; gate exits 0.
- [ ] T10 Repeat. needs: T9. A script outside the gate runs the bracket 20 times in a row and then each planted fault once (an over-large fillet, a missing sketch, a killed worker); every planted fault must end failed with a record, never succeeded. Evidence: its output quoted: 20 of 20 passed, every planted fault failed.
- [ ] T11 Readiness rows. needs: T10. FreeCAD rows in `docs/cad-agent/reports/PRODUCTION_READINESS.md`, each citing its test. Evidence: readiness-lint and gate exit 0.
- [ ] T12 Independent check. needs: T11. Council with the geometry, operations, adapters and records items. Evidence: the chairman's list in the Journal, each item reproduced or rejected; gate exits 0.
- [ ] T13 (human) Signoff. needs: T12. The human opens the T9 `.FCStd` in the FreeCAD GUI and sees the Body, sketches and features. Evidence: the signoff line in the Journal.

## Journal
- 2026-11-23 · L11/T0 · human decision in chat, during L10/T1a: "i approve install  FreeCAD at L11 T0." With L10 T1(c), this lets the agent run T0 although it is marked (human): record the winget package id and source here, then install FreeCAD 1.1.x.
- 2026-11-23 · L11/T0 · started T0. L10 closed, so L11 is the active loop. Package checked before install, per the human's approval: winget id `FreeCAD.FreeCAD`, version 1.1.4 (the last planned 1.1.x maintenance release, with two FCStd file-handling security fixes), publisher FreeCAD Team, source `winget` (https://cdn.winget.microsoft.com/cache), installer type nullsoft, installer URL https://github.com/FreeCAD/FreeCAD/releases/download/1.1.4/FreeCAD_1.1.4-Windows-x86_64-py311-installer.exe, SHA256 845f7101d33faf257a82a0cadc5f4f3804441f46ee493eb32b92fcf9c7147a24, licence LGPL-2.0-or-later. Installing with `winget install --id FreeCAD.FreeCAD --exact --version 1.1.4 --source winget --silent`.
- 2026-11-23 · L11/T0 · passed · gate green (the L10 T6 run 4 gate; this tick installs software and changes only this ledger) · commit see git log · Decision line: the human's approval above, with L10 T1(c). The first `winget install` downloaded the installer and "Successfully verified installer hash", then "Installer failed with exit code: 2" because drive C: had 0 bytes free. With the human's approval in chat, space was freed (hibernation off, 4.75 GB; the cad-AI release build, test temp folders, npm and bun caches, and the Codex runtimes cache; Docker's 40.5 GB disk left alone at the human's choice); the human approved the retry and the admin prompt. The retry, same package and hash: "Successfully verified installer hash", "Successfully installed", exit 0, per-user install. Evidence: `C:\Users\unicentrale\AppData\Local\Programs\FreeCAD 1.1\bin\python.exe -c "import FreeCAD; print(FreeCAD.Version())"` printed "['1', '1', '4', '20260928 (Git shallow)', 'Unknown', '2026/09/28 13:46:34', '(HEAD detached at 4fd3bf320)', '4fd3bf320d9566a27e60069fc8387448aaa3a094']", exit 0; that interpreter is "Python 3.11.14". 6.40 GB free afterwards · Direction: goal unchanged; a supported FreeCAD environment exists for the bracket workflow · Next: T1
