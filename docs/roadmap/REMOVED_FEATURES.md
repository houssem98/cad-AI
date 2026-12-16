# Removed features: backlog

L10 removed these from the shipped app because they showed work that no record backed. The human asked, on 2026-11-23, to keep them for later development, and then to have the eight screens back now: L10 T8 restored them, each under a demo label with its false claims reworded. The modules below stay removed. This file says where each one is kept and what would make it real.

## Where the code is

Every file below is in the product repo's git history. The local tag pre-l10-features (on cad-AI commit e110e10, the last commit before L10's deletions) holds all of them. To bring one file back into the working tree, from the program repo root:

    git -C cad-AI checkout pre-l10-features -- <path from the tables below>

A restored screen must pass the honesty test before it ships again: either a record backs what it shows, or it carries a demo label and joins LABELLED in cad-AI/e2e/honesty.e2e.ts.

## Screens

| Feature | File (removed) | Removed in | What it faked | What would make it real |
|---|---|---|---|---|
| Overview | src/components/views/OverviewView.tsx | L10 T2, cad-AI 8a4ce88 | demo projects and adapters under a Demo Mode badge | a dashboard over real requests, jobs and task manifests (GET /api/requests/:id/manifest, GET /api/jobs) |
| Text-to-CAD | src/components/views/TextToCadView.tsx | L10 T2, cad-AI 8a4ce88 | a timer that applied fixed parameters | a front for POST /api/requests, which the AI CAD Agent already runs for real (L5); FreeCAD-native in L12 |
| Simulation Intelligence | src/components/views/SimulationIntelligenceView.tsx | L10 T2, cad-AI 8a4ce88 | a made-up stress formula and a timed fake solve | L16 FEM (FreeCAD FEM with a real solver); made real in L16 T3: the screen shows only finished fem jobs, each with its record |
| Verification Center | src/components/views/VerificationCenterView.tsx | L10 T2, cad-AI 8a4ce88 | fixed sample checks under a "Deterministic B-Rep" badge | a view over the kernel's inspection records and each task's manifest (verification, errors, recoveries) |
| Reverse Engineering | src/components/views/ReverseEngineeringView.tsx | L10 T5a, cad-AI d2b19e7 | a fixed "99.6% in tolerance" surface fit and a button with no handler | a mesh or point-cloud import and fit; no loop plans it yet |
| Projects | src/components/views/ProjectsView.tsx | L10 T5a, cad-AI d2b19e7 | fixed sample projects | a projects table grouping documents and tasks in the store; no loop plans it yet |
| Integrations | src/components/views/IntegrationsView.tsx | L10 T5a, cad-AI d2b19e7 | three CAD apps shown connected, with ping times | adapter status from the worker's capability manifest: FreeCAD in L11, SolidWorks in L9 (needs a license) |
| Administration | src/components/views/AdministrationView.tsx | L10 T5a, cad-AI d2b19e7 | fixed users, a fixed operation ledger and a SOC2 / ISO 27001 badge | users and roles once there is sign-in; the ledger can read the real records and manifests; no certification claim without an audit |

## Modules (dead code)

| Module | File (removed) | Removed in | What it did | Status |
|---|---|---|---|---|
| Agent orchestrator | src/services/agent/agentOrchestrator.ts | L10 T3, cad-AI 45414ab | reported native CAD execution when a flag was set | replaced by the L5 agent (text2cad, toolLoop); reference only |
| Verification engine | src/services/verification/verificationEngine.ts | L10 T3, cad-AI 45414ab | computed "verified" results with no kernel | replaced by the kernel's own inspection; reference only |
| CAD generators | src/services/cad/cadGenerators.ts | L10 T3, cad-AI 45414ab | string templates of CAD macros, never run | replaced by kernel operations; reference only |
| Operation IR | src/services/cad/cadOperationIR.ts | L10 T3, cad-AI 45414ab | typed operation records used only by the orchestrator | may help L12's FreeCAD operation set; compare with the live operation schema first |
| Export dialog | src/components/modals/ExportModal.tsx | L10 T3, cad-AI 45414ab | zipped generated macros (the only user of jszip) | rebuild over the real POST /api/documents/:id/export route; reinstall jszip only if a zip is needed |
| Desktop bridge | desktop-companion/bridge.ts | L10 T3, cad-AI 45414ab | a SolidWorks bridge that never connected | L9 (SolidWorks adapter) and L11 (FreeCAD adapter) |

## Smaller removals

- L10 T6, cad-AI bc755b2: the sidebar's "Enterprise Edition · Unlimited CAD · Upgrade Plan" badge; Engineering Copilot's "Validated Physics" badge and an invented ASME Y14.5 excerpt. Restore only with a real plan system, and only with real standard text.

## One loop per screen, after L17

The human's plan (2026-11-23): once L11 to L17 are done, each screen above gets its own loop to make it world class, built on real records rather than restored as it was. Each loop starts from the old file at pre-l10-features as a visual reference only, and ships only what the honesty test accepts. Order and budgets are set when the first one starts.

| Screen | What its loop builds on |
|---|---|
| Overview | the request, job and task-manifest routes |
| Text-to-CAD | the L5 agent and, for FreeCAD, L12 |
| Simulation Intelligence | L16 FEM |
| Verification Center | kernel inspections and task manifests |
| Reverse Engineering | a mesh or point-cloud import and fit (new) |
| Projects | a projects table in the store (new) |
| Integrations | adapter health and manifests: FreeCAD (L11), SolidWorks (L9) |
| Administration | sign-in, roles, and the real records as its audit ledger (new) |
