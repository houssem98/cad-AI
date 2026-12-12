# L32 Release

A product someone else can install and pay for: a signed installer that brings its own runtimes, accounts, model tiers with a spend meter, and an on-premise package. From `docs/roadmap/FREECAD_ROADMAP.md#5.3 Deployment` and `docs/roadmap/FREECAD_ROADMAP.md#5.1 Enterprise governance`. Needs L14, L22, L27. Budget in `docs/LOOP_GRAPH.md`; rules in `docs/LOOP_CONVENTIONS.md`.

Target: on a clean Windows machine with nothing installed, the signed installer installs an app that builds and verifies a part, and each user sees their model tier and remaining budget.

Deciding rule, fixed before T2 starts: T0 to T4 are ticked; the installer smoke test passes on a clean virtual machine with no Python or FreeCAD; the signature verifies; a user's spend stops at their budget with a clear message; a user cannot read another user's documents or jobs; `npm run gate` exits 0; the human's signoff line (T6) is in the Journal.

## Current state (read 2026-12-12)

- `docs/cad-agent/reports/PRODUCTION_READINESS.md#An unsigned per-user NSIS installer`.
- `docs/cad-agent/reports/PRODUCTION_READINESS.md#One model, set by the server; there is no tier selector`.
- The reference's tier selector and window: `docs/cad-agent/research/PRODUCT_FEATURE_MATRIX.md#| 12 | Model selection |`, `docs/cad-agent/research/PRODUCT_FEATURE_MATRIX.md#| 15 | User experience |`.

## Tasks

- [ ] T0 (human) Decisions. needs: none. Code-signing certificate, billing provider, and which runtimes ship inside the installer (escalation: sign, publish, external services). Evidence: the human's decision lines in the Journal.
- [ ] T1 Tiers and meter. needs: none. A tier selector next to send, per-tier spend metered per user, a monthly budget gauge, a hard stop at the budget. Evidence: the tests quoted; gate exits 0.
- [ ] T2 Bundled runtimes. needs: T0. The installer carries the Python worker and FreeCAD (or the kernel) so nothing must be preinstalled. Evidence: the smoke test on a clean virtual machine quoted.
- [ ] T3 Accounts. needs: T1. Sign-in, per-user data folders, roles; every route checks the user; secrets stay out of logs and bundles (I10). Evidence: the access tests quoted; gate exits 0.
- [ ] T4 Signing. needs: T0, T2. The installer and app signed; the smoke test checks the signature. Evidence: the smoke line quoted.
- [ ] T5 Independent check. needs: T3, T4. Council with the AI, records, jobs and states items. Evidence: the chairman's list in the Journal; gate exits 0.
- [ ] T6 (human) Signoff. needs: T5. Evidence: the signoff line in the Journal.

## Journal
