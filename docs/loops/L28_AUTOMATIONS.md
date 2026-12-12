# L28 Automations

The agent turns a finished request into a saved, parameterised workflow of typed operations that replays in one click. The reference writes macros as code; we do not (I6). Needs L19. Budget in `docs/LOOP_GRAPH.md`; rules in `docs/LOOP_CONVENTIONS.md`.

Target: any completed request can be saved as a workflow with named inputs, and replaying it at new inputs gives geometry the inspection verifies.

Deciding rule, fixed before T2 starts: T1 to T4 are ticked; 10 workflows made by the agent from recorded requests each replay at 3 new input sets on both adapters, every replay verified against its analytic volume; no workflow holds anything but typed operations; `npm run gate` exits 0; the human's signoff line (T6) is in the Journal.

## Current state (read 2026-12-12)

- Workflows exist but the agent cannot make them: `docs/cad-agent/reports/PRODUCTION_READINESS.md#the agent does not generate them and there is no editor`.
- The reference's macros: `docs/cad-agent/research/PRODUCT_FEATURE_MATRIX.md#| 9 | Macro generation |`.

## Tasks

- [ ] T1 From a request. needs: none. Build a workflow from a request's records: its operations, with the dimensions the request stated turned into named inputs (L19 variables). Evidence: the test quoted; gate exits 0.
- [ ] T2 Replay. needs: T1. Replay at new inputs on both adapters, each verified; an input that makes an invalid solid fails typed. Evidence: the tests quoted; gate exits 0.
- [ ] T3 Library. needs: T2. Save, favourite, rename and run from the Automation Studio, with loading, empty, error, running and completed states distinct. Evidence: the e2e test quoted; gate exits 0.
- [ ] T4 Eval. needs: T3. The 10 workflows at 3 input sets each. Evidence: the runner's lines quoted.
- [ ] T5 Independent check. needs: T4. Council with the operations, records, states and evals items. Evidence: the chairman's list in the Journal; gate exits 0.
- [ ] T6 (human) Signoff. needs: T5. Evidence: the signoff line in the Journal.

## Journal
