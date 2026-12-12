# L22 Live session

The agent works in the document the user has open, as the reference does in its host, proven first on the FreeCAD GUI (free, no licence) through a contract every host adapter then implements. Needs L12. Budget in `docs/LOOP_GRAPH.md`; rules in `docs/LOOP_CONVENTIONS.md`.

Target: with FreeCAD open on the user's own part, a request reads the active document and selection, writes its features into that document's tree as one undoable step, and refuses when the user changed the document underneath it.

Deciding rule, fixed before T2 starts: T0 to T5 are ticked; a test drives a running FreeCAD GUI: a request on a user-made part adds its features to that document, one undo removes them all, a selected face named in a request is the face the feature uses, and a document edited by the user after the agent read it is refused with no change; the live calls are in the adapter contract and `check_adapter` passes; `npm run gate` exits 0; the human's signoff line (T7) is in the Journal.

## Current state (read 2026-12-12)

- There is no open document to work in: `docs/cad-agent/reports/PRODUCTION_READINESS.md#there is no live CAD application, so no active document, selection or reload of one`.
- The reference works in the open model and reads the active document and selection: `docs/cad-agent/research/PRODUCT_FEATURE_MATRIX.md#| 1 | CAD Agent |`, `docs/cad-agent/research/PRODUCT_FEATURE_MATRIX.md#| 2 | CAD document context |`.
- Typed operations already give "refuse on a changed document": `docs/cad-agent/architecture/AGENT_ORCHESTRATION.md#refuse on a changed document`.
- The SolidWorks port is L9: `docs/cad-agent/reports/PRODUCTION_READINESS.md#Needs SolidWorks (L9 T1); the app reports that no CAD application is connected`.

## Tasks

- [ ] T0 (human) Approve. needs: none. The loop places a small macro of its own in FreeCAD's user macro folder that serves the worker protocol on 127.0.0.1 only. Evidence: the human's decision line in the Journal.
- [ ] T1 Spike. needs: T0. Inside the FreeCAD GUI: the macro answers health, reads ActiveDocument and the selection, and runs one sketch and pad into the open document. Evidence: the spike's output quoted.
- [ ] T2 Contract. needs: T1. Live calls in the adapter contract: attach, active document, selection as typed references, document revision; `check_adapter` covers them, and an adapter without a live session answers unsupported. Evidence: the contract test quoted; gate exits 0.
- [ ] T3 Write and undo. needs: T2. A request's operations land in the user's document inside one transaction; one undo removes them; a failure rolls back. Evidence: the GUI test quoted; gate exits 0.
- [ ] T4 Stale document. needs: T3. The agent records the revision it read; a user edit after that read refuses the next operation and asks to reload. Evidence: the test quoted; gate exits 0.
- [ ] T5 App. needs: T4. The app's header shows the attached host and active document instead of "No CAD connection", and the agent panel names the selection. Evidence: an e2e test against a stubbed live adapter quoted; gate exits 0.
- [ ] T6 Independent check. needs: T5. Council with the operations, records, states and adapters items. Evidence: the chairman's list in the Journal; gate exits 0.
- [ ] T7 (human) Signoff. needs: T6. The human opens a part of their own in FreeCAD, selects a face, and asks for a feature on it in the app. Evidence: the signoff line in the Journal.

## Journal
