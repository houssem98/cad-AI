# L30 Engineering checks

Mass properties, tolerance stack-ups, manufacturing-process checks and defeaturing for simulation. From `docs/roadmap/FREECAD_ROADMAP.md#4.3 Engineering simulation`. Needs L15, L16. Budget in `docs/LOOP_GRAPH.md`; rules in `docs/LOOP_CONVENTIONS.md`.

Target: each check answers with numbers an analytic oracle confirms, and says plainly what it did not check.

Deciding rule, fixed before T2 starts: T1 to T4 are ticked; mass and centre of mass match the analytic values within 1e-6 relative on both adapters for 5 parts and 2 assemblies; a worst-case and an RSS stack-up match hand calculations on 3 assembly chains; each manufacturing rule fires on a planted violation and stays quiet on a clean part; a defeatured copy removes exactly the features under the stated size, with the volume change reported; `npm run gate` exits 0; the human's signoff line (T6) is in the Journal.

## Current state (read 2026-12-12)

- `docs/cad-agent/reports/PRODUCTION_READINESS.md#The material is a name in the kernel's inspection; no density, mass or material library`.
- The reference updates mass, runs stack-ups, switches processes and defeatures for analysis (its demo page, read 2026-12-12).

## Tasks

- [ ] T1 Mass properties. needs: none. Density from the material library, mass and centre of mass in the inspection, on both adapters. Evidence: the two-adapter test quoted; gate exits 0.
- [ ] T2 Defeature. needs: T1. A defeatured copy for simulation: fillets, holes and features under a stated size removed, the original untouched, the volume change recorded. Evidence: the test quoted; gate exits 0.
- [ ] T3 Stack-up. needs: T1. A 1D chain of dimensions with tolerances across an L15 assembly; worst-case and RSS results. Evidence: the tests against hand calculations quoted; gate exits 0.
- [ ] T4 Manufacturing rules. needs: T1. Minimum wall, hole depth to diameter, draft for casting and bend radius for sheet metal; a process change that a rule forbids is reported with the feature that breaks it. Evidence: the planted-violation tests quoted; gate exits 0.
- [ ] T5 Independent check. needs: T4, T2, T3. Council with the geometry, specs and evals items. Evidence: the chairman's list in the Journal; gate exits 0.
- [ ] T6 (human) Signoff. needs: T5. Evidence: the signoff line in the Journal.

## Journal
