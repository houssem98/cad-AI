# FreeCAD Program

Written 2026-11-23 from `docs/roadmap/FREECAD_ROADMAP.md` (the human's input, frozen) and the code as read that day. Loops L10 to L17 in `docs/LOOP_GRAPH.md` execute it; rules are `docs/LOOP_CONVENTIONS.md`. This file is the plan's reasoning. The ledgers are the plan.

## Milestone that matters

`docs/roadmap/FREECAD_ROADMAP.md#MechForge autonomously creates a parametric bracket in FreeCAD, inspects its native feature tree, recovers from an intentional failure, saves and reopens the document, exports STEP, and passes all independent acceptance checks.`

L11 builds it without a model, L12 puts the agent on it, L14 measures it. Everything else waits for that measurement.

## What the input gets wrong about this repo

Checked against code on 2026-11-23. The input says itself that its file tree is a proposal (`docs/roadmap/FREECAD_ROADMAP.md#This is a proposed architecture, not a claim that these files currently exist.`); its status column was never checked against code.

| Input says | Code says | Consequence |
| --- | --- | --- |
| Build a TypeScript adapter contract and a Python bridge with dispatcher, protocol and security modules | The contract exists in Python: `cad-AI/worker/adapter.py#class Adapter:`, its suite `cad-AI/worker/adapter_contract.py#def check_adapter(adapter):`, a stdio JSON-lines worker `cad-AI/worker/main.py#p.add_argument("--adapter", choices=["double", "kernel", "freecad"], default="double")` (the third choice since L11 T1), and a configurable interpreter `cad-AI/src/services/cad/cadWorker.ts#process.env.CAD_PYTHON ?? 'python'` | FreeCAD is a third `Adapter` subclass run under FreeCAD's own Python. No new protocol, no new TypeScript layer |
| A FreeCAD companion over a local network socket with pairing, origin checks and auth | The worker is a child process on stdio: no port, nothing to pair | Headless FreeCAD first. A live GUI attach is a later loop only if the human wants to watch a session; the socket rules apply then |
| Run `bun run test` | Scripts are npm: `cad-AI/package.json#"test": "vitest run --maxWorkers=2 --exclude` | Use `npm run gate` |
| Transactions and rollback "Partial" | Each operation saves a checkpoint and a failed, hung, cancelled or crashed one restores it: `cad-AI/src/services/cad/executor.ts#the document was restored from its checkpoint` | Op-level transactions exist. On FreeCAD the checkpoint becomes a real `.FCStd` save, which gives native save and reopen almost free |
| Durable jobs "Implemented in code" | Jobs survive a restart as FAILED, none resumes: `docs/cad-agent/reports/PRODUCTION_READINESS.md#An interrupted job ends failed; none resumes` | Resume is not done. Not on the critical path |
| Assembly creation "Partial" | `docs/cad-agent/reports/PRODUCTION_READINESS.md#A worker function with one mate kind (face to face)` | L15, after the benchmark |
| Drawing understanding "Partial" | `docs/cad-agent/reports/PRODUCTION_READINESS.md#Images and PDFs are refused as unsupported` | Raster and PDF reading stay out of scope |
| Typed IR of about 24 operation kinds up front | 14 kinds today: `cad-AI/schema/cad-operation.schema.json#"type": { "enum": ["new_part"` | A kind joins the schema only when a ledger task or a CADBench task needs it, with a failing test first |
| Prevent fake success (S0.4) | Live module screens still fake work. See the next table | L10 fixes this first |

## Fake work in the shipped app today

The honesty test walks only the workspace tabs (`cad-AI/e2e/honesty.e2e.ts#for (const tab of ['Feature Tree'`), so module screens escaped it until L10 T2. Read 2026-11-23:

- Text to CAD screen: a timer applies fixed parameters instead of running anything: cad-AI/src/components/views/TextToCadView.tsx, setTimeout with length: 80 (removed in L10)
- Simulation screen: a made-up stress formula and a timed fake solve: cad-AI/src/components/views/SimulationIntelligenceView.tsx, a factor of 2.8 (removed in L10)
- Verification center: fixed sample checks under a "Deterministic B-Rep" badge: cad-AI/src/components/views/VerificationCenterView.tsx, state seeded from INITIAL_VERIFICATION_CHECKS (removed in L10)
- Overview: demo projects and adapters: cad-AI/src/components/views/OverviewView.tsx, a Demo Mode badge (removed in L10)
- Until L10 T2, only one module screen labelled its demo data: `cad-AI/src/components/views/AssemblyIntelligenceView.tsx#data-testid="demo-label"`

Five more module screens make no API call and were not read line by line; L10 T2 classified them (its Journal), and L10 T5a deleted four of them; Engineering Copilot stays, labelled.

Dead code that shipped in the installer until L10 T3 (`cad-AI/package.json#"src/**",`): an orchestrator that reports native execution when a flag is set (cad-AI/src/services/agent/agentOrchestrator.ts#? 'NATIVE_CAD_EXECUTED' (removed in L10)), a verifier that certifies parameters, not geometry (cad-AI/src/services/verification/verificationEngine.ts#isCertified: failedCount === 0, (removed in L10)), an export dialog nothing opens (cad-AI/src/App.tsx#const [isExportModalOpen, setIsExportModalOpen] = useState(false); (removed in L10)) whose files are string templates (cad-AI/src/services/cad/cadGenerators.ts#export function generateSTEPFile(params: CADModelParameters): string { (removed in L10)), and an unused companion (cad-AI/desktop-companion/bridge.ts#export class DesktopCADCompanion { (removed in L10)).

## Architecture decision

One executor, one contract, adapters behind it:

```
agent tool loop -> operation schema -> executor (approval, deadline, checkpoint, record)
                                          |
                          stdio JSON lines, one worker process
                 +------------------------+------------------------+
           kernel adapter (system Python 3.12,            FreeCAD adapter (FreeCAD's bundled
           build123d): tests, previews,                   Python 3.11): native PartDesign
           independent measurement                        features, Sketcher, .FCStd
```

- FreeCAD 1.1 is the current stable line (1.1.4 on freecad.org, read 2026-11-23); its Windows build bundles Python 3.11, and this machine's Python is 3.12 with build123d 0.13.0, so the two adapters cannot share a process. That is also what makes the second check independent of the first engine's own report.
- Independent verification: the FreeCAD adapter's own inspection is one witness; the kernel worker re-importing FreeCAD's STEP is a second; a hand-written analytic volume in the test is the oracle. Both engines sit on OpenCASCADE, so only the analytic value is fully independent, and the ledgers say so.
- The FreeCAD checkpoint is `.FCStd`: native save and reopen through the path the executor already tests.

## Out of scope, with the reason

- Enterprise SSO, multi-tenant isolation, encryption at rest: a local single-user desktop app with no second user. Approval, permission levels and the operation log exist (L8 T3).
- CFD, scan-to-CAD, design optimization, raster and PDF drawing reading: no ledger task needs them before the benchmark exists.
- Engineering memory (input section 3.3): no failing case needs it yet.
- Comparison with the reference product: it runs on SolidWorks, which is not installed (L9 T0). The input itself forbids a mismatched comparison. BLOCKED, not faked.
- Calendar weeks: loops count ticks and spend; dates are not a gate.

## Known risks

- Edge references by index (the contract's fillet case uses `c03:edge:0`) can point at a different edge after a recompute in FreeCAD. L13 T2 tests it.
- Whether the FreeCAD Assembly and TechDraw workbenches work fully headless is unknown. L15 T1 and L17 T1 are spikes that record what works before any build task is written.
- The gate already fails on memory below about 1.5 GB free (L8 Journal). A FreeCAD worker adds a process; check free RAM before the gate.
