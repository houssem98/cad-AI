# L19 Parameters

Global variables, equations that drive dimensions, configurations, and sketch relations the user states. From `docs/roadmap/FREECAD_ROADMAP.md#2.2 Constraint solver intelligence`. Needs L18. Budget in `docs/LOOP_GRAPH.md`; rules in `docs/LOOP_CONVENTIONS.md`.

Target: a part driven by named variables and equations rebuilds correctly when one changes, switches between named configurations, and keeps the sketch relations its request stated.

Deciding rule, fixed before T2 starts: T1 to T6 are ticked; `scripts/eval-parameters.mjs` (new) passes its holdout of edit-a-variable and switch-a-configuration tasks in 12 of 15 cases in each of 3 runs, each case checked against its analytic volume; the CADBench task `docs/roadmap/FREECAD_ROADMAP.md#- Change dimensions while preserving design intent` passes in 3 of 3 runs; `npm run gate` exits 0; the human's signoff line (T8) is in the Journal.

## Current state (read 2026-12-12)

- One dimension can change at a time and no relation can be stated: `docs/cad-agent/reports/PRODUCTION_READINESS.md#no operation adds or edits a constraint`.
- The reference offers equations, global variables and configurations: `docs/cad-agent/research/PRODUCT_FEATURE_MATRIX.md#| 6 | Assembly intelligence |`.

## Tasks

- [ ] T1 Spike. needs: none. In FreeCAD's Python, headless: a variable set and expressions bound to a pad depth and a sketch width, a change and a recompute; the same on the kernel through its operation history. No product code. Evidence: the spike's output quoted.
- [ ] T2 Variables and equations. needs: T1. Operations to set a variable and bind a dimension to an expression, with a failing schema test first; a changed variable rebuilds both adapters to the analytic volume; a cycle or an undefined name fails typed. Evidence: the two-adapter test quoted; gate exits 0.
- [ ] T3 Configurations. needs: T2. Named sets of variable values; switching rebuilds; each record names the configuration it ran under. Evidence: the test quoted; gate exits 0.
- [ ] T4 Sketch relations. needs: T1. Equal, symmetric, tangent, coincident and fixed-distance relations; every FreeCAD sketch keeps zero degrees of freedom; a relation that over-constrains fails typed and changes nothing. Evidence: the test quoted; gate exits 0.
- [ ] T5 Agent tools. needs: T2, T3, T4. The agent can name variables from a request ("make the wall thickness a variable") and asks when a relation is ambiguous. Evidence: recorded replays on both adapters quoted; gate exits 0.
- [ ] T6 Eval. needs: T5. Run `scripts/eval-parameters.mjs` (new) on its holdout, 3 runs. Evidence: the runner's verdict lines and the spend quoted.
- [ ] T7 Independent check. needs: T6. Council with the geometry, operations, specs and evals items. Evidence: the chairman's list in the Journal; gate exits 0.
- [ ] T8 (human) Signoff. needs: T7. The human builds a part with a thickness variable, changes it, and switches a configuration in the app, then opens it in FreeCAD. Evidence: the signoff line in the Journal.

## Journal
