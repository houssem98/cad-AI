# L24 Inventor

An Inventor adapter behind the same contract, with the live session of L22. Inventor is one of the reference's three supported hosts and the cheapest seat checked on 2026-12-12 (a 30-day trial exists). Needs L18, L22. Budget in `docs/LOOP_GRAPH.md`; rules in `docs/LOOP_CONVENTIONS.md`.

Target: the operation kinds Inventor can build pass the contract on Inventor, each matching the kernel's solid, and the bracket workflow runs live in an open Inventor part.

Deciding rule, fixed before T2 starts: T0 to T5 are ticked; on the machine holding the Inventor seat, the Inventor suite passes with every claimed kind matching the kernel (volume within 1e-6 relative, bounding box within 1e-6 mm) and the manifest claiming only what that suite proves; its output is quoted; the gate on this machine runs the adapter's offline tests and exits 0; the human's signoff line (T7) is in the Journal.

## Current state (read 2026-12-12)

- The contract a host meets: `cad-AI/worker/adapter_contract.py#def check_adapter`.
- The SolidWorks port waits on a licence in L9: `docs/roadmap/FREECAD_ROADMAP.md#| SolidWorks adapter | Missing | Native integration | P1 |`.

## Tasks

- [ ] T0 (human) Seat. needs: none. An Inventor seat (trial or paid) whose terms allow this use, and its version; the reference lists 2024 to 2026. Evidence: the human's line in the Journal naming the seat and version.
- [ ] T1 Spike. needs: T0. From Python: reach Inventor's automation interface, make a sketch, an extrude and a hole, read the browser tree. No product code. Evidence: the spike's output quoted.
- [ ] T2 Adapter. needs: T1. `cad-AI/worker/adapter_inventor.py` (new) meets `check_adapter` for the kinds it claims; every other kind answers unsupported. Evidence: the contract test quoted.
- [ ] T3 Equality. needs: T2. Each claimed kind builds the kernel's solid. Evidence: the two-adapter suite quoted.
- [ ] T4 Live. needs: T3. The L22 live calls on an open Inventor part. Evidence: the suite quoted.
- [ ] T5 Bracket. needs: T4. The L11 bracket and the recorded replays on Inventor. Evidence: the suite quoted; gate here exits 0.
- [ ] T6 Independent check. needs: T5. Council with the geometry, operations, records and adapters items. Evidence: the chairman's list in the Journal.
- [ ] T7 (human) Signoff. needs: T6. Evidence: the signoff line in the Journal.

## Journal
