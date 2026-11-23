# L10 Truth

Stage 0 of `docs/roadmap/FREECAD_ROADMAP.md#Stage 0 — Engineering truth and stabilization`. Needs L8. Budget in `docs/LOOP_GRAPH.md`; rules in `docs/LOOP_CONVENTIONS.md`; reasoning in `docs/roadmap/FREECAD_PROGRAM.md`.

Target: `docs/roadmap/FREECAD_ROADMAP.md#No simulated execution reports native success.`

Deciding rule, fixed before T2 starts: T0 to T5 are ticked, the extended honesty test walks every routed module screen and finds no claim that no record backs, `npm run gate` exits 0, and the human's signoff line (T7) is in the Journal.

## Current state (read 2026-11-23)

- Fake module screens and dead code: `docs/roadmap/FREECAD_PROGRAM.md#Fake work in the shipped app today`.
- The honesty test covers the workspace tabs only: `cad-AI/e2e/honesty.e2e.ts#for (const tab of ['Feature Tree'`.

## Tasks

- [x] T0 Re-verify. needs: none. Free RAM, then `npm run gate` on a clean tree. Evidence: the gate's summary lines quoted, exit 0.
- [x] T1 (human) Decisions. needs: T0. One multiple-choice ask covering: (a) each fake screen named in the program file: delete it, or keep it behind a visible demo label like the assembly screen; (b) delete the dead code named there; (c) install FreeCAD 1.1.x (human installs, or the agent runs the installer the human names); (d) the model spend caps for L12 and L14. Evidence: the answers in the Journal.
- [ ] T2 Honesty sweep. needs: T1. Extend `cad-AI/e2e/honesty.e2e.ts` to open every routed module screen and run the same false-claim check, plus a check that a screen whose data is fixed shows a demo label; it must fail on today's screens first. Then apply T1(a); a citation in `docs/roadmap/FREECAD_PROGRAM.md` that the change breaks becomes plain text marked "(removed in L10)". Read the five screens the program file did not read and classify each in the Journal. Evidence: the failing run quoted, then `npm run gate` exits 0.
- [ ] T3 Dead code. needs: T1. Apply T1(b): delete the files named, and any test or import that only they used; broken citations in the program file are handled as in T2. Evidence: `npm --prefix cad-AI run lint` and `npm run gate` exit 0; `cad-AI/src/services/agent/agentOrchestrator.ts` no longer exists unless T1(b) kept it.
- [ ] T4 Task manifest. needs: T0. Compare the operation record's fields with the input's manifest list (`docs/roadmap/FREECAD_ROADMAP.md#Every CAD task must produce a traceable execution manifest:`). Add only what is missing (expected: CAD application version, recovery count, one roll-up per task), each with a failing test first. Evidence: the field diff in the Journal; the new test passes; gate exits 0.
- [ ] T5 Readiness refresh. needs: T2, T3, T4. Update `docs/cad-agent/reports/PRODUCTION_READINESS.md` rows touched by T2 to T4. Evidence: `node scripts/readiness-lint.mjs` and the gate exit 0.
- [ ] T6 Independent check. needs: T5. Council with the states, records and clean room items of the attack list. Evidence: the chairman's list in the Journal, each item reproduced or rejected; gate exits 0.
- [ ] T7 (human) Signoff. needs: T6. The human clicks through every module screen once. Evidence: the signoff line in the Journal.

## Journal
- 2026-11-23 · L10 · human decision in chat, multiple choice, asked before T0 to batch it with the baseline question: commit the FreeCAD program docs locally (the .docx stays untracked) and the human frees RAM before the gate; T1(a,b) "Delete fakes + dead code (Recommended)"; T1(c) "Agent installs via winget": at L11 T0 the agent looks up the winget package, shows its id and source, and installs after that check; T1(d) "Halve: $10 / $15": L12 budget $10, L14 budget $15, edited in `docs/LOOP_GRAPH.md`. T1 is ticked with these answers once T0 passes.
- 2026-11-23 · L10/T0 · started T0. L9 waits on its human T0, so by driver rule 3 L10 is the active loop.
- 2026-11-23 · L10/T0 · passed · gate green · commit see git log, base a08722b · Free RAM 1.35 GB at first check; the human closed Chrome tabs and the gate started at 3.72 GB. Gate on a clean tree: "graph-lint: 41 docs · 406 citations (156 file, 0 line range, 243 literal, 7 planned)", "graph-lint: clean", "readiness-lint: 15 matrix modules, 15 with a row; 25 parity claims, 25 with a row; 6 security requirements, 6 with a row; 0 problem(s)", "clean-room-lint: clean", "gate-guard: clean · HEAD..working tree", "bundle-scan: 6 files, 3733070 bytes, 1 key variable value(s) set, 0 key(s) found", "Tests  145 passed (145)", "88 passed in 24.99s", "holdout: 15 of 15 cases build their reference, pass every check, and catch every planted fault", "step2cad: 16 of 16 cases pass (13 to rebuild, 3 unsupported)", "drawing2cad self-check: 49 of 49 cases as expected, 200 of 200 planted faults caught", "51 passed (4.8m)", "1 passed (4.0m)" (installed-app smoke), exit=0. The only stderr was Vite's configLoader warning, which PowerShell wrapped as NativeCommandError; not a failure · Direction: goal unchanged; L10 removes screens that claim work no record backs before any FreeCAD work starts · Next: T1 Decisions (answers already in this Journal)
- 2026-11-23 · L10/T1 · passed · gate green (the T0 gate; this tick changes only this ledger, and graph-lint is clean) · commit see git log · The human's four answers, given in chat before T0 and recorded in the first entry above, are the evidence: delete the fakes and the dead code, the agent installs FreeCAD via winget after showing the package, caps halved to $10 and $15 · Direction: goal unchanged · Next: T2 Honesty sweep
