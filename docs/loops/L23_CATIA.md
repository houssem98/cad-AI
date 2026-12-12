# L23 CATIA

A CATIA adapter behind the same contract, with the live session of L22. From `docs/roadmap/FREECAD_ROADMAP.md#| CATIA V5 adapter | Missing | Enterprise adapter | P2 |`. Needs L18, L22. Budget in `docs/LOOP_GRAPH.md`; rules in `docs/LOOP_CONVENTIONS.md`.

Target: the operation kinds CATIA can build pass the contract on CATIA, each matching the kernel's solid, and the bracket workflow runs live in an open CATIA part.

Deciding rule, fixed before T2 starts: T0 to T5 are ticked; on the machine holding the CATIA seat, the CATIA suite passes with every claimed kind matching the kernel (volume within 1e-6 relative, bounding box within 1e-6 mm) and the manifest claiming only what that suite proves; its output is quoted; the gate on this machine runs the adapter's offline tests and exits 0; the human's signoff line (T7) is in the Journal.

## Current state (read 2026-12-12)

- The contract a host meets: `cad-AI/worker/adapter_contract.py#def check_adapter`; FreeCAD claims every kind: `cad-AI/worker/adapter_freecad.py#SUPPORTED = set(TYPES)`.
- Nothing runs CATIA yet. On 2026-12-12 the human asked about using an acquaintance's licence; the loop uses only a seat whose licence allows our use (a seat of our own, or a test run by the licence holder on his own machine), never a shared login (I8).

## Tasks

- [ ] T0 (human) Seat. needs: none. A CATIA seat the licence allows us to use, and its version: V5 or 3DEXPERIENCE (the automation interfaces differ). Evidence: the human's line in the Journal naming the seat and version.
- [ ] T1 Spike. needs: T0. From Python on that machine: reach CATIA's automation interface, make a sketch, a pad and a hole, read the specification tree. No product code. Evidence: the spike's output quoted.
- [ ] T2 Adapter. needs: T1. `cad-AI/worker/adapter_catia.py` (new) meets `check_adapter` for the kinds it claims; every other kind answers unsupported. Evidence: the contract test quoted.
- [ ] T3 Equality. needs: T2. Each claimed kind builds the kernel's solid. Evidence: the two-adapter suite quoted.
- [ ] T4 Live. needs: T3. The L22 live calls on an open CATIA part: active document, selection, one undoable write, stale refusal. Evidence: the suite quoted.
- [ ] T5 Bracket. needs: T4. The L11 bracket and the recorded replays on CATIA. Evidence: the suite quoted; gate here exits 0.
- [ ] T6 Independent check. needs: T5. Council with the geometry, operations, records and adapters items. Evidence: the chairman's list in the Journal.
- [ ] T7 (human) Signoff. needs: T6. Evidence: the signoff line in the Journal.

## Journal
