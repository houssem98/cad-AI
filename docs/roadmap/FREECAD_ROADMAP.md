> Frozen copy of the human's input `new-roadmapmechforge.docx`, extracted 2026-11-23. Removed: inline image links and image-count lines; the state diagram's CSS is replaced by its state names. Nothing else changed. Loops cite this file; never edit it.

# MechForge AI — World-Class Roadmap
## FreeCAD-first, open-source, native CAD execution platform
Your decision to use FreeCAD first is the right engineering strategy. You don't need a SolidWorks license to build, test, and validate the core of MechForge.
The goal should not be to make MechForge a clone of MecAgent. It should become a stronger engineering agent by combining native CAD execution, deterministic geometry, recovery, drawing understanding, assembly reasoning, and evidence-backed verification.
### The strategy
- FreeCAD = first real native CAD integration and free test environment.
- OpenCascade / build123d = independent geometry development and automated testing.
- MechForge agent = planner, engineer, executor, verifier and recovery system.
- MecAgent = competitive benchmark, not your architecture template.
- SolidWorks / CATIA V5 = future adapter targets, not blockers to core development.
The important architecture decision is to avoid building your agent around one CAD application. Build a universal CAD execution core, then connect FreeCAD first.
## 1. FreeCAD-first architecture
FreeCAD is especially useful because its Python scripting API allows documents, objects, geometry and the application itself to be controlled programmatically. Its official documentation describes scripting, macros, external scripts, command-line operation, and headless workflows.
GitHub+2
### Target architecture
MechForge AI — Engineering Agent
Planner · design intent · CAD reasoning · critic · recovery
Universal CAD IR
Typed operations · units · dependencies · preconditions · constraints
Execution Manager
Transactions · approvals · retries · checkpoints
Verification Manager
Geometry · constraints · tolerance · evidence
CAD Adapter Contract
Common capabilities, operation mapping, errors and evidence contract
FreeCAD
Phase 1
SolidWorks
Later
CATIA V5
Later
Kernel adapter
Existing foundation
Artifact & evidence layer
FCStd · STEP · STL · DXF · PDF · native screenshots · logs · verification manifests
### The critical design rule
Do not replace your existing kernel executor with FreeCAD.
Instead, build an adapter interface and make both engines implement it.
| Engine | Primary purpose |
| --- | --- |
| build123d | Fast isolated geometry tests, deterministic unit tests |
| FreeCAD | Real native parametric documents, feature trees, constraints, desktop workflow |
| STEP exchange | Interoperability between kernels and CAD applications |
| Future SolidWorks adapter | Competitive commercial CAD workflow |
| Future CATIA adapter | Enterprise aerospace/automotive CAD environment |

# 2. The world-class roadmap
This is the roadmap I would execute to transform the existing repository—not start a new project.
Target: 24 weeks · Six engineering stages · Gate-based advancement · No fake completion
Stage 0 — Engineering truth and stabilization
Weeks 1–2 · Foundation
Establish reproducible builds, tests and evidence rules before major expansion.
Stage 1 — FreeCAD native execution
Weeks 3–6 · First real CAD integration
Connect to FreeCAD, create documents, execute features, inspect, rebuild and export.
Stage 2 — Mechanical CAD intelligence
Weeks 7–10 · Parametric engineering
Constraints, design intent, feature trees, assemblies and drawing interpretation.
Stage 3 — Autonomous execution reliability
Weeks 11–14 · Execution engine
Transactional plans, recovery, resumability, independent verification and task memory.
Stage 4 — Engineering intelligence
Weeks 15–19 · Beyond CAD generation
Drawing-to-CAD, assemblies, simulation, engineering analysis and design alternatives.
Stage 5 — Enterprise and competitive benchmark
Weeks 20–24 · Production readiness
Security, governance, reproducible benchmark, deployment and adapter readiness.
## Stage 0 — Engineering truth and stabilization
Weeks 1–2 · Do not add major features
### Objectives
- Establish a trustworthy baseline for the current main branch.
- Separate demo screens from real functions.
- Make the existing kernel and agent loop testable in isolation.
- Correct implementation-status claims.
- Prevent fake successful CAD execution.
### Tasks
| Task | Implementation |
| --- | --- |
| S0.1 | Run full TS tests, Python tests, lint, build and E2E |
| S0.2 | Create feature-to-code evidence matrix |
| S0.3 | Add structured capability states: implemented, partial, simulated, missing, blocked |
| S0.4 | Remove false native execution success |
| S0.5 | Create reproducible task fixtures |
| S0.6 | Save baseline benchmark artifacts |
| S0.7 | Build a consistent artifact directory and execution manifest |

### Required artifact
Every CAD task must produce a traceable execution manifest:
- Task ID
- Prompt
- CAD IR plan
- Engine/adapter version
- CAD version
- Operations executed
- Native or kernel document identifier
- Warnings and errors
- Rebuild status
- Verification results
- Export paths
- Hashes
- Execution duration
- Recovery count
- Final outcome
### Gate S0
- All current tests run in CI.
- Test results are recorded.
- No simulated execution reports native success.
- Existing kernel workflow reproducible.
- No unexplained test failures.
# Stage 1 — FreeCAD native execution adapter
Weeks 3–6 · Highest-priority engineering milestone
## 1.1 Install and establish the free CAD environment
FreeCAD
Free, open source, suitable as your first native CAD target.
[Official downloads](https://www.freecad.org/downloads.php?utm_source=chatgpt.com) · [Source repository](https://github.com/FreeCAD/FreeCAD?utm_source=chatgpt.com)
FreeCAD Python API
Create, modify and inspect CAD documents using FreeCAD's embedded Python environment.
[Official documentation repository](https://github.com/FreeCAD/FreeCAD-documentation?utm_source=chatgpt.com)
FreeCAD supports Python automation, macros, external scripts and command-line/headless workflows. This makes it possible to test many workflows without purchasing commercial CAD licenses.
GitHub+2
## 1.2 Build the FreeCAD adapter
Create an adapter that executes real operations inside FreeCAD.
Recommended target structure:

services/
  cad/
    adapters/
      contracts/
        CADAdapter.ts
        AdapterCapabilities.ts
        AdapterErrors.ts
      freecad/
        FreeCADAdapter.ts
        FreeCADClient.ts
        FreeCADSession.ts
        FreeCADExecutor.ts
        FreeCADCapabilities.ts
        FreeCADEvidence.ts
        protocol/
          schemas.ts

worker/
  freecad/
    bridge/
      server.py
      protocol.py
      dispatcher.py
      security.py
    operations/
      document.py
      sketch.py
      part_design.py
      inspection.py
      drawing.py
      assembly.py
      export.py
    tests/
      integration/
      fixtures/
This is a proposed architecture, not a claim that these files currently exist.
### Adapter contract
Every adapter should support the same contract:
| Method | Required behavior |
| --- | --- |
| connect() | Establish and validate a real CAD session |
| disconnect() | Close session cleanly |
| getCapabilities() | Return actual supported operations |
| createDocument() | Create native document |
| getDocumentState() | Inspect current document |
| execute() | Execute typed CAD operations |
| recompute() | Trigger native rebuild |
| inspectFeatureTree() | Return native features and dependencies |
| inspectGeometry() | Return kernel geometry measurements |
| save() | Save native file |
| reopen() | Close and reopen saved file |
| export() | Export requested format |
| verify() | Execute supported verification checks |
| getEvidence() | Return machine-readable proof |
| recover() | Recover a failed task or known checkpoint |

Capability declarations must be generated or validated against the adapter's actual supported methods—not manually set to true because a roadmap phase is complete.
## 1.3 FreeCAD communication architecture
Use a local, authenticated companion connection.
MechForge desktop application
Local bridge client
Authenticated · Versioned · Capability-negotiated
FreeCAD companion workbench / native Python bridge
FreeCAD application and document
PartDesign · Sketcher · Draft · TechDraw · Assembly
The companion should be a FreeCAD-side extension or workbench that starts a bridge from within the application. MechForge should discover and pair with it, then negotiate the supported capabilities.
Do not depend on arbitrary remote Python execution as your primary integration contract. Use explicit CAD operation schemas and a safe dispatcher.
### Bridge requirements
- Local-only network binding.
- Explicit pairing.
- Per-session authorization.
- Origin validation.
- Message schemas and versioning.
- Operation allowlist.
- Request IDs and idempotency.
- Execution timeouts.
- Document locks.
- Safe cancellation.
- Audit records.
- Connection health and reconnection.
- No arbitrary script execution from model output.
- Refuse commands if the session or document state is uncertain.
## 1.4 Native workflow #1: Mechanical mounting bracket
The first real autonomous workflow should be one small, measurable part.
Input request
Create a parametric mounting bracket with a base plate, a vertical flange, four mounting holes, a rounded external corner and a specified material. Save the editable FreeCAD file and export STEP.
The task should be fixed to exact dimensions in the benchmark.
### Native execution sequence
1. Connect to the real FreeCAD application.
2. Detect version and active document.
3. Create a new document.
4. Create a sketch for the base.
5. Apply dimensional constraints.
6. Extrude the base.
7. Create flange sketch.
8. Extrude flange.
9. Create holes using constrained geometry.
10. Apply fillet/chamfer.
11. Recompute.
12. Inspect native feature tree.
13. Validate geometry and dimensions.
14. Save as .FCStd.
15. Close the document.
16. Reopen the saved document.
17. Recompute again.
18. Verify geometry persists.
19. Export STEP.
20. Import STEP into a fresh document.
21. Compare geometry and measurements.
22. Generate an evidence package.
### Acceptance criteria
| Metric | Acceptance |
| --- | --- |
| Process connection | Actual FreeCAD session |
| Document creation | Verified native document |
| Features | Native parametric features, not imported mesh-only geometry |
| Sketch constraints | Expected dimensions and constraints |
| Rebuild | No native recompute errors |
| Feature tree | Expected feature names/types and dependency structure |
| Solid validity | Valid solid(s) |
| Volume | Within declared tolerance |
| Bounding box | Within declared tolerance |
| Hole count | Correct count |
| Save/reopen | Successful and identical geometry |
| STEP export | Successful |
| STEP re-import | Geometry preserved within tolerance |
| Evidence | All required artifacts captured |

This is the first milestone that should be considered a real CAD execution success.
## 1.5.5 FreeCAD adapter test strategy
Create three levels:
- Unit tests: IR validation, parameter calculation, operation conversion, retry policy.
- Integration tests: Start FreeCAD, create real documents, execute features and inspect geometry.
- End-to-end tests: MechForge → bridge → FreeCAD → save/reopen → export → independent verification.
Do not make all integration tests depend on GUI interaction. Where FreeCAD command-line mode is sufficient, use it. GUI-dependent tests should be separate and run on an environment that actually has FreeCAD installed.
## Gate S1
You cannot advance until the bracket workflow passes at least 20 consecutive automated runs on your supported FreeCAD environment.
Target:
- 20/20 successful document creations.
- 20/20 rebuilds.
- 20/20 save/reopen cycles.
- 20/20 exports.
- 20/20 geometry checks.
- Zero silent false successes.
## Stage 2 — Mechanical CAD intelligence
Weeks 7–10 · Move from shapes to engineering intent
The agent must stop thinking in terms of isolated geometry operations and begin understanding the engineering relationships behind the model.
### 2.1 Typed CAD IR — upgrade the existing IR
The current CAD IR must become a universal engineering language.

type CADOperation =
  | CreateDocument
  | CreateSketch
  | AddSketchGeometry
  | AddConstraint
  | Extrude
  | Revolve
  | Sweep
  | Loft
  | Pocket
  | Hole
  | Fillet
  | Chamfer
  | Pattern
  | Mirror
  | Shell
  | Boolean
  | CreateDatum
  | CreateAssembly
  | CreateMate
  | AssignMaterial
  | ModifyFeature
  | SuppressFeature
  | InspectGeometry
  | ExportArtifact;
Every operation must contain:
- Stable operation ID.
- Target document and body.
- Units.
- Parameters.
- Preconditions.
- Dependencies.
- Expected results.
- Reversibility classification.
- Approval requirement.
- Adapter requirements.
- Verification requirements.
### 2.2 Constraint solver intelligence
Build a sketch-intelligence layer for:
- Coincident.
- Horizontal.
- Vertical.
- Parallel.
- Perpendicular.
- Tangent.
- Equal.
- Symmetric.
- Concentric.
- Distance.
- Angle.
- Radius.
- Diameter.
- Fixed geometry.
The agent must be able to inspect a sketch and answer:
- Is it fully constrained?
- Which degrees of freedom remain?
- What constraints are missing?
- Are constraints redundant or conflicting?
- Can a dimension change without breaking the model?
- Is the sketch stable under parameter variation?
### 2.3 Feature-tree reasoning
The AI must understand the model as a dependency graph rather than a list of button presses.
Sketch — Base
Pad — Base plate
Sketch — Flange
Pad — Flange
Sketch — Hole pattern
Pocket — Mounting holes
Fillet — Final feature
Add capabilities:
- Explain why each feature exists.
- Identify upstream dependencies.
- Predict which features may break after a modification.
- Repair failed feature references.
- Change dimensions while preserving design intent.
- Suggest a simpler feature tree.
### Gate S2
- 30 parameter-change tests.
- Sketch constraints inspected from the native CAD system.
- Dependency graph recovered from actual native features.
- Agent can modify an existing model without rebuilding the entire part.
- Failed feature references produce actionable repair proposals.
## Stage 3 — Autonomous execution reliability
Weeks 11–14 · Reliable autonomy
This is where MechForge should differentiate from simple CAD chat agents.
### 3.1 Transactional execution
Implement:
- Operation-level transactions.
- Plan-level transactions.
- Checkpoints.
- Rollback to previous known-good state.
- Revision locking.
- Idempotency.
- Timeouts.
- Cancellation.
- Recovery after CAD application crashes.
- Resumable workflows.
### Execution state machine
States shown in the original diagram (its edges were lost in extraction): CREATED, VALIDATING, READY, REJECTED, APPROVAL_REQUIRED, EXECUTING, DENIED, REBUILDING, VERIFYING, COMMITTED, FAILED, RECOVERY, EXPORTED.
### 3.2 Recovery agent
When a feature fails:
1. Capture native CAD error.
2. Identify failed operation.
3. Capture current feature tree and geometry.
4. Classify failure.
5. Identify impacted dependencies.
6. Propose safe repair candidates.
7. Verify the repair plan.
8. Apply the repair with approval if required.
9. Rebuild.
10. Compare with original design intent.
11. Continue or restore checkpoint.
The recovery agent must have a strict attempt limit. No endless loops.
### 3.3 Context-aware agent memory
Create engineering memory, not a generic chatbot memory.
Store:
- Part design history.
- User-approved design decisions.
- Units and standards.
- Known failure patterns.
- CAD adapter version.
- Reusable feature patterns.
- Verification failures.
- Successful recovery solutions.
- User-specific workflow preferences.
Memory must distinguish facts, assumptions, suggestions and approved decisions.
### Gate S3
- Crash recovery demonstrated.
- Partial failures recover safely.
- Rollback does not leave corrupted state.
- Agent does not duplicate features when retrying.
- Failed tasks remain failed until verified.
- Recovery success measured across a test set.
## Stage 4 — Engineering intelligence
Weeks 15–19 · Turn MechForge into an engineering assistant
### 4.1 Drawing intelligence
Move beyond simple DXF plates.
| Capability | Required |
| --- | --- |
| PDF engineering drawings | Parsing and page classification |
| Raster drawings | OCR and image understanding |
| Vector drawings | Entity extraction |
| View detection | Front, top, side, isometric, section |
| Dimension extraction | Numeric dimensions, units and tolerances |
| GD&T | Feature control frames and datum relationships |
| Cross-view consistency | Detect contradictions |
| Confidence | Confidence per extracted datum |
| Reconstruction | Parametric native model |
| Verification | Compare reconstructed geometry against drawing |

Create a pipeline:
Drawing → Page detection → View detection → Geometry extraction → Dimensions → Constraint graph → 3D reconstruction → Native CAD → Verification → Drawing/model comparison
Do not automatically invent missing dimensions.
### 4.2 Assembly intelligence
Implement real assembly execution:
- Multiple native components.
- Component placement.
- Coordinate systems.
- Face/edge/axis selection.
- Mates and joints.
- Fixed and movable components.
- Assembly hierarchy.
- Interference detection.
- Clearance analysis.
- BOM.
- Exploded views.
- Assembly instructions.
The agent should be able to reason:
This shaft cannot rotate because the current constraint set fully locks its rotational degree of freedom.
That is engineering reasoning based on real constraints, not a text response.
### 4.3 Engineering simulation
Start with a real open-source solver.
Recommended integration architecture:
| Layer | Candidate |
| --- | --- |
| CAD geometry | FreeCAD / OpenCascade |
| Mesh | Gmsh |
| Structural solver | CalculiX |
| CFD later | OpenFOAM |
| Geometry preparation | Native CAD or STEP |
| Results | Stress, displacement, strain, convergence |
| AI | Setup assistant and result explanation |

CalculiX
[Official website](https://www.calculix.de/?utm_source=chatgpt.com)
Gmsh
[Official website](https://gmsh.info/?utm_source=chatgpt.com)
Important engineering constraint
AI-generated simulation setups must never be presented as validated engineering results without checking:
- Material properties.
- Loads.
- Boundary conditions.
- Contacts.
- Mesh quality.
- Solver convergence.
- Units.
- Assumptions.
- Appropriate safety factors.
The agent can assist in setup and analysis, but the simulation results need validation and appropriate engineering review.
### Gate S4
- At least one assembly created from native parts.
- Real interference test.
- Real drawing-to-CAD reconstruction on a test corpus.
- One solver-backed FEA workflow completed.
- Verification includes mesh and solver quality.
- Results include assumptions and uncertainty.
## Stage 5 — Enterprise and competitive platform
Weeks 20–24 · Production-grade platform
### 5.1 Enterprise governance
Build real governance rather than UI mockups.
| Module | Required capability |
| --- | --- |
| Identity | Authentication, SSO-ready design |
| Authorization | Role-based permissions |
| CAD policy | Operation allowlist and risk levels |
| Approval | Human approval for consequential operations |
| Audit | Immutable or tamper-evident operation logs |
| Tenant isolation | Separate projects, users and artifacts |
| Data | Encryption, retention and deletion |
| Model governance | Model versions, prompts and output tracking |
| Cost governance | Limits per project, job and user |
| Evidence | Reproducible execution manifests |
| Admin | Policy configuration and monitoring |

### 5.2 CAD risk classification
Not every CAD operation should be treated equally.
| Risk class | Example | Default policy |
| --- | --- | --- |
| Low | Inspect dimensions | Automatic |
| Low | Create new empty document | Automatic |
| Medium | Create new features | Execute with validation |
| Medium | Modify existing dimensions | Preview and validate |
| High | Delete complex feature tree | Approval |
| High | Modify critical tolerances | Approval |
| High | Replace original document | Approval + backup |
| Critical | Engineering release | Human sign-off |

### 5.3 Deployment
Target deployment modes:
- Desktop companion.
- Local-only mode.
- Personal workstation.
- Engineering team workspace.
- On-premise deployment.
- Enterprise-managed deployment.
The cloud should never need to receive a native CAD file if the user chooses a local-only workflow.
## 3. The complete capability gap tracker
This is the proposed target state against the previous review—not a claim of completed work.
Priority: P0 = blocks core product, P1 = major capability, P2 = advanced capability
| Capability | Current position | Target | Priority |
| --- | --- | --- | --- |
| FreeCAD connection | Missing | Reliable native companion | P0 |
| FreeCAD execution | Missing | Native operations with proof | P0 |
| FreeCAD document lifecycle | Missing | Create/edit/rebuild/save/reopen | P0 |
| FreeCAD feature tree | Missing | Inspect and modify tree | P0 |
| CAD IR | Partial | Universal typed IR | P0 |
| Sketch constraints | Partial | Native constraint reasoning | P0 |
| Agent tool loop | Implemented | Production execution loop | P0 |
| Approval workflow | Partial | Real execution gate | P0 |
| Transaction engine | Partial | Full plan transactions | P0 |
| Rollback | Partial | Native recovery | P0 |
| Geometry verification | Partial | Strong evidence-based verification | P0 |
| Independent verifier | Missing | Second verification path | P1 |
| Durable jobs | Implemented in code | Crash-safe production queue | P1 |
| Drawing generation | Implemented, limited | Professional drawings | P1 |
| Drawing understanding | Partial | General drawing intelligence | P1 |
| STEP reconstruction | Partial | Broader editable reconstruction | P1 |
| Assembly creation | Partial | Native multi-component assemblies | P1 |
| Mate reasoning | Partial | Constraint-driven assembly intelligence | P1 |
| BOM | Partial | Full BOM and traceability | P1 |
| FEA | Missing | Solver integration | P1 |
| CFD | Missing | Later solver workflow | P2 |
| Reverse engineering | Missing | Scan-to-CAD | P2 |
| Design optimization | Missing | Constraint-driven optimization | P2 |
| FreeCAD adapter | Missing | Production adapter | P0 |
| SolidWorks adapter | Missing | Native integration | P1 |
| CATIA V5 adapter | Missing | Enterprise adapter | P2 |
| RBAC | Partial | Enterprise security | P1 |
| Audit system | Partial | Tamper-evident traceability | P1 |
| Benchmark harness | Partial | Reproducible task benchmark | P0 |
| MecAgent comparison | Missing | Fair measured comparison | P0 |

## 4. Build a benchmark that can actually beat MecAgent
Do not compete using feature counts, marketing claims, screenshots or number of modules.
Compete on completed engineering tasks.
### Benchmark v1 — 20 mechanical CAD tasks
## MechForge CADBench
Fixed tasks · Identical specifications · Repeated runs · Artifact verification
Part creation — 5 tasks
- Parametric bracket with hole pattern
- Shaft with stepped diameters
- Bearing housing
- Enclosure with lid
- Mounting plate with slots
Editing — 5 tasks
- Change dimensions while preserving design intent
- Add a hole to an existing part
- Modify a pattern
- Change a fillet
- Repair a failed feature
Drawing — 4 tasks
- Generate a 3-view drawing
- Reconstruct a part from vector drawings
- Detect inconsistent dimensions
- Generate a dimensioned drawing
Assembly — 3 tasks
- Assemble shaft and bearing
- Assemble plate and fasteners
- Detect incorrect interference
Reliability — 3 tasks
- Recover after an invalid operation
- Recover after a worker crash
- Resume a multi-operation job after interruption
### Metrics
| Metric | What it measures |
| --- | --- |
| Task completion | Correct final artifact |
| Geometric accuracy | Dimensions and shape deviation |
| Design intent | Correct parametric feature structure |
| Feature-tree quality | Editability and dependencies |
| Constraint quality | Sketch stability |
| Recovery success | Correct recovery from failures |
| Reliability | Repeated-run consistency |
| Intervention rate | Amount of human help |
| Latency | Total execution time |
| Cost | LLM/API cost per successful artifact |
| Verification | Evidence-based validation pass rate |
| Export success | STEP/DXF/FCStd deliverable quality |

### Scoring
Do not invent a score before you have results.
Use a weighted score only after defining the ground truth and independent evaluator.
A reasonable starting proposal:
| Metric | Weight |
| --- | --- |
| Geometry correctness | 30% |
| Engineering constraints | 20% |
| Parametric editability | 15% |
| Reliability/recovery | 15% |
| Export and round-trip | 10% |
| Time | 5% |
| Cost | 5% |
| Total | 100% |

Require 3–5 repeated runs per task. Report raw results, not only averages. A tool that succeeds once and fails four times is not reliable autonomy.
### Fair comparison protocol
For every task:
- Same task prompt.
- Same dimensions.
- Same starting document, where applicable.
- Same CAD environment or equivalent native environment.
- Same hardware, where feasible.
- No human intervention unless the task explicitly permits it.
- Same acceptance criteria.
- Same number of retries.
- Record all failed attempts.
- Evaluate artifacts using an independent checker.
- Record cost and elapsed time.
MecAgent should be tested on the same native FreeCAD tasks only if it officially supports that CAD environment; otherwise, compare each product on its supported native CAD target and explicitly disclose the environment difference. Don't manufacture a direct comparison where the tools do not operate in the same environment.
## 5. What “world-class” means for every module
These are exit criteria for the roadmap. A module is not complete merely because its UI exists.
## CAD Agent
- Understands requirements, units and ambiguity.
- Generates valid typed plans.
- Uses real adapter tools.
- Learns from geometry feedback.
- Bounded retries and repair.
- Knows when it cannot solve the task.
## CAD Execution
- Real CAD process.
- Real native features.
- Native rebuild.
- Native feature-tree inspection.
- Transactions.
- Recovery.
- Save/reopen.
- Exports.
## Verification
- Geometry validity.
- Dimensional tolerances.
- Topology.
- Volume and mass properties.
- Hole and feature measurements.
- Design requirements.
- Export round-trip.
- Verification provenance.
## Drawing Intelligence
- PDF, DXF, raster inputs.
- View classification.
- Dimension extraction.
- GD&T and tolerance interpretation.
- Cross-view consistency.
- Parametric reconstruction.
- Uncertainty reporting.
## Assembly Intelligence
- Native components.
- Mates.
- Degrees of freedom.
- Collision and clearance.
- BOM.
- Assembly hierarchy.
- Exploded views.
## Simulation
- Real mesh.
- Real solver.
- Valid material data.
- Loads and boundary conditions.
- Convergence.
- Results.
- Independent engineering checks.
## Enterprise
- Authentication.
- RBAC.
- Policy enforcement.
- Audit trail.
- Multi-tenant isolation.
- Data protection.
- Deployment control.
- Human approval.
## 6. Free resources and testing stack
You can develop the majority of this roadmap without buying CAD licenses.
Recommended open-source stack
FreeCAD — Native parametric CAD, Python API, documents and feature trees.
[Website](https://www.freecad.org/?utm_source=chatgpt.com) · [GitHub](https://github.com/FreeCAD/FreeCAD?utm_source=chatgpt.com)
build123d — Programmatic geometry, fast testing and OpenCascade-based modeling.
[GitHub](https://github.com/gumyr/build123d?utm_source=chatgpt.com)
OpenCascade — Geometry engine foundation.
[Website](https://dev.opencascade.org/?utm_source=chatgpt.com)
Gmsh — Mesh generation and meshing tests.
[Website](https://gmsh.info/?utm_source=chatgpt.com)
CalculiX — Open-source structural FEA.
[Website](https://www.calculix.de/?utm_source=chatgpt.com)
OpenFOAM — Open-source CFD, later phase.
[Website](https://www.openfoam.com/?utm_source=chatgpt.com)
Development and testing tools
| Tool | Purpose |
| --- | --- |
| pytest | Python worker testing |
| Vitest | TypeScript tests |
| Playwright | UI and workflow testing |
| GitHub Actions | CI |
| SQLite | Execution and job persistence |
| JSON Schema / Zod | Typed operation validation |
| OpenCascade checks | Geometry evidence |
| STEP round-trip tests | Interoperability |
| Artifact manifests | Reproducibility |

FreeCAD's official documentation also describes command-line and headless modes, making it particularly suitable for automated CAD test workflows.
reqrefusion.github.io+2
## 7. Your next sprint — what to execute now
Do not execute all 24 weeks in one giant AI coding task. Use gated loops, with tests and code review after each milestone.
## Sprint 1 — Native FreeCAD proof
10 working days
Days 1–2: Audit current executor, bridge and worker; define adapter interface.
Days 3–4: Install FreeCAD test environment, implement process/session discovery and companion bridge.
Days 5–6: Implement real native document creation, sketches, pad, hole and recompute.
Days 7–8: Feature-tree inspection, native file save/reopen, STEP export.
Day 9: Verification and round-trip tests.
Day 10: CI, repeat-run acceptance tests, evidence report and failure audit.
## Sprint 1 must finish with these artifacts
- Real .FCStd file.
- Real .STEP file.
- Native feature-tree JSON.
- Operation execution log.
- Verification report.
- Screenshots of FreeCAD.
- Automated test results.
- 20-run reliability report.
## 8. The implementation priority I would enforce
Build in this order, without skipping gates:
FreeCAD native connection
Prove MechForge can communicate with an actual FreeCAD session.
Native parametric operations
Sketch → constraint → pad → pocket → fillet → rebuild.
Save/reopen/export
Verify native document persistence and STEP interoperability.
Evidence-based verification
Prove the artifact matches its specifications.
Recovery
Fail, diagnose, recover, retry and validate.
Drawing intelligence
Read engineering drawings and generate editable native CAD.
Assemblies
Components, mates, interference and BOM.
Real simulation
Mesh and solver integration with validated engineering setup.
Benchmark
Same tasks, repeatable measurements, compare competitors.
Enterprise
Governance, deployment, policy and audit.
## 9. The master prompt for Claude Code
Use this prompt to generate the detailed repository-specific execution plan first. It should inspect your real code before writing a roadmap.
# MechForge AI — FreeCAD-First World-Class CAD Roadmap
Act as a principal CAD automation architect, mechanical engineer, Python/TypeScript systems engineer, autonomous-agent researcher, QA lead, and ruthless code auditor.
Repository:
[https://github.com/houssem98/cad-AI](https://github.com/houssem98/cad-AI)
## OBJECTIVE
Transform the existing MechForge AI repository into a reliable autonomous mechanical CAD execution platform that can compete with MecAgent on measurable workflows.
We have no commercial CAD license for development. Use FreeCAD as the first native CAD target and open-source tools for testing. Do not require SolidWorks or CATIA licenses to build, test, or validate the core platform.
Do not create a new project. Upgrade the existing repository.
## NON-NEGOTIABLE RULES
1. Inspect the current main branch and all relevant source before proposing code.
2. Never infer implementation from README, roadmap, status labels, UI screens or commit messages.
3. Distinguish code present, runtime verified, tests passing, simulation, partial implementation and missing.
4. Do not fabricate test results, benchmark scores, API capabilities or completed tasks.
5. Never report native CAD success unless a real CAD application executed the operation.
6. Do not report verification success without artifact-backed measurements.
7. Preserve the existing architecture where reasonable; refactor only when justified.
8. No placeholder implementation disguised as production.
9. No arbitrary AI-generated Python execution inside CAD.
10. Every operation must be typed, validated, permission checked, logged and recoverable.
11. Never overwrite user files without approval and backup.
12. All milestones must have acceptance tests and explicit gates.
13. Do not claim the project beats MecAgent without reproducible comparative evidence.
14. Keep FreeCAD as the first native integration. SolidWorks and CATIA V5 are later adapters.
15. Keep build123d/OpenCascade for isolated geometry tests and rapid testing.
## TARGET ARCHITECTURE
Implement a universal CAD execution architecture:
User Request
→ Engineering Intent Parser
→ Typed CAD IR
→ Plan Validator
→ Approval / Policy
→ Transaction Manager
→ CAD Adapter Contract
→ Native CAD Execution
→ Rebuild
→ Feature-tree inspection
→ Geometry Verification
→ Save / Reopen
→ Export / Round-trip
→ Evidence Manifest
→ Final Answer
FreeCAD must implement the adapter contract first.
Existing build123d executor remains a separate kernel adapter, not a replacement for FreeCAD.
## ROADMAP PHASES
### Phase 0 — Truth audit and baseline
Inspect the entire repo.
Audit:
- README
- IMPLEMENTATION_STATUS
- architecture docs
- roadmap
- package scripts
- TypeScript
- Python workers
- bridge
- executor
- agent loop
- verification
- drawings
- assembly
- jobs
- automation
- UI
- tests
- CI
- security
- packaging
Create a code-backed capability matrix.
Run and report actual commands:
- bun run test
- bun run lint
- Python pytest suite
- bun run e2e
- build
- installer smoke test when available
Do not claim tests passed if not executed.
Correct misleading completion labels. Every capability must be marked:
IMPLEMENTED
RUNTIME_VERIFIED
TESTED
PARTIAL
SIMULATED
MISSING
BLOCKED
### Phase 1 — Universal CAD adapter contract
Design an adapter abstraction that is not tied to FreeCAD.
Methods:
- connect
- disconnect
- getCapabilities
- getSessionInfo
- createDocument
- getDocumentState
- execute
- recompute
- inspectFeatureTree
- inspectGeometry
- save
- reopen
- export
- verify
- getEvidence
- recover
Use runtime-validated typed schemas.
Operations must include:
- stable ID
- units
- document/body target
- parameters
- dependencies
- preconditions
- expected result
- reversibility
- approval requirement
- adapter requirements
- verification requirements
### Phase 2 — FreeCAD companion and adapter
Build an actual FreeCAD native integration.
Requirements:
- FreeCAD-side companion/workbench or safe bridge.
- Real process/session discovery.
- Authenticated pairing.
- Capability negotiation.
- Versioned protocol.
- Local-only binding.
- Host/origin validation.
- Request correlation IDs.
- Timeouts.
- Idempotency.
- Document locking.
- Safe cancellation.
- Operation allowlist.
- Structured error handling.
- No arbitrary AI code execution.
Build operations:
- create document
- create body
- create sketch
- geometry
- sketch constraints
- pad
- pocket
- hole
- revolve
- fillet
- chamfer
- pattern
- mirror
- shell
- boolean
- datum
- material
- inspect
- save
- reopen
- export
Use FreeCAD native objects and parametric features wherever possible.
### Phase 3 — First end-to-end bracket
Create a deterministic test bracket with:
- Base plate
- Vertical flange
- Hole pattern
- Fillet
- Material
- Exact dimensions
Execute:
1. Connect to actual FreeCAD.
2. Detect version and session.
3. Create native document.
4. Create sketches.
5. Apply dimensional constraints.
6. Pad base.
7. Pad flange.
8. Add holes.
9. Apply fillet.
10. Recompute.
11. Inspect feature tree.
12. Validate geometry.
13. Save FCStd.
14. Close.
15. Reopen.
16. Recompute.
17. Inspect again.
18. Export STEP.
19. Import STEP into fresh document.
20. Compare geometry.
21. Produce evidence manifest.
Acceptance gate:
20 consecutive successful automated runs.
All expected features exist.
Geometry measurements match within declared tolerance.
Save/reopen works.
Export and re-import pass.
Zero false successes.
### Phase 4 — CAD IR and design-intent intelligence
Implement and validate:
- sketches
- constraints
- datum references
- feature dependencies
- units
- tolerances
- parameter modification
- feature suppression
- feature-tree recovery
Agent must inspect fully constrained vs under-constrained sketches, identify conflicting constraints and explain design dependencies.
### Phase 5 — Transactional execution and recovery
Implement:
- operation transactions
- plan transactions
- checkpoint
- rollback
- revisions
- idempotency
- crash recovery
- retries
- cancellation
- document recovery
- failed-feature diagnosis
- bounded repair
Test failures deliberately and ensure failed tasks cannot be reported as successful.
### Phase 6 — Drawing intelligence
Support:
- PDF
- raster
- vector DXF
- OCR
- view detection
- front/top/side/isometric
- sections
- dimensions
- units
- tolerances
- GD&T
- datums
- cross-view consistency
- uncertainty
Pipeline:
Drawing
→ page detection
→ view classification
→ geometry extraction
→ dimension extraction
→ constraint graph
→ 3D reconstruction
→ native FreeCAD model
→ verification
→ drawing/model comparison
Never silently invent missing dimensions.
### Phase 7 — Assembly intelligence
Implement real native assemblies:
- components
- placements
- coordinate systems
- mates
- joints
- degrees of freedom
- hierarchy
- interference
- clearance
- BOM
- exploded views
Integrate the existing standalone assembly kernel into the actual agent and UI.
### Phase 8 — Real simulation
Integrate open-source solvers only after real CAD workflows are stable.
Evaluate:
- Gmsh
- CalculiX
- OpenFOAM later
Implement:
- material validation
- mesh
- mesh-quality checks
- loads
- boundary conditions
- contacts
- solver execution
- convergence
- stress
- displacement
- results
- verification
- limitations
No fake FEA UI.
### Phase 9 — Independent verification
Verification must evaluate actual artifacts.
Checks:
- B-Rep validity
- solid count
- topology
- dimensions
- volume
- mass
- bounding box
- hole count
- locations
- clearances
- tolerances
- design constraints
- feature tree
- native file reopen
- STEP round-trip
Use a second independent geometry-check path wherever practical.
Produce evidence-backed verification reports. Separate:
- verified
- failed
- inconclusive
- not checked
### Phase 10 — Durable jobs
Implement:
- durable queue
- restart recovery
- heartbeats
- cancellation
- idempotency
- retry policies
- progress from real operations
- logs
- artifacts
- job versioning
- concurrency limits
- failure state
Progress must be derived from actual execution, never fabricated timers.
### Phase 11 — Enterprise governance
Implement:
- authentication
- RBAC
- tenant isolation
- project isolation
- policy engine
- approval
- audit
- model/prompt version tracking
- retention
- encryption
- data access policy
- deployment policy
- cost limits
Do not mark UI-only governance as complete.
### Phase 12 — Benchmark
Create 20 fixed CAD tasks:
- 5 part creation
- 5 editing
- 4 drawing
- 3 assembly
- 3 recovery
Run 3–5 repeated trials per task.
Metrics:
- task success
- geometric accuracy
- feature-tree quality
- design intent
- constraint quality
- recovery success
- human intervention
- time
- cost
- export success
- verification quality
Compare MechForge with MecAgent only on tasks and environments that can be fairly matched. Record environment differences.
Do not invent scores.
## DELIVERABLES
Create these repo documents:
docs/roadmap/MECHFORGE_FREECAD_FIRST_ROADMAP.md
docs/architecture/CAD_ADAPTER_CONTRACT.md
docs/architecture/FREECAD_COMPANION_ARCHITECTURE.md
docs/benchmarks/MECHFORGE_CADBENCH.md
docs/quality/CAPABILITY_EVIDENCE_MATRIX.md
docs/quality/FIRST_NATIVE_CAD_ACCEPTANCE.md
Roadmap must include:
- Existing source mapping
- Exact files to modify
- New files
- Dependency order
- Tasks
- Risks
- Acceptance tests
- Gate criteria
- Estimated effort
- Status
## EXECUTION STYLE
Do not attempt all phases in one giant change.
Start with Phase 0 audit and Phase 1 adapter contract.
Then execute Phase 2 and Phase 3 in small loops.
For each loop:
1. Inspect source.
2. Write a plan.
3. Implement.
4. Run targeted tests.
5. Run regression tests.
6. Review diff.
7. Report evidence.
8. Mark status honestly.
9. Stop if the acceptance gate fails.
Do not change roadmap phases to complete just because files were created.
## FINAL GOAL
MechForge should be able to receive a mechanical engineering task, reason about the design, create a parametric native FreeCAD model, execute features safely, inspect its native feature tree, detect errors, recover, rebuild, save, reopen, export, and independently verify the deliverable.
FreeCAD is the first adapter.
The universal IR, agent, execution manager, verification system, benchmark and governance must be designed so that future SolidWorks and CATIA V5 adapters can reuse them without rewriting the entire product.
Begin by auditing the current repository and producing the exact implementation roadmap. Do not make changes until the audit and plan are reviewed.
## My ruthless recommendation
You have a major advantage: you can build and validate the real CAD execution infrastructure without paying for SolidWorks or CATIA.
FreeCAD should be your first real integration. Use the existing build123d worker as a fast test engine, FreeCAD as the native execution target, and eventually introduce other CAD adapters without changing the agent's core.
Your next milestone isn't "19 phases complete" or another impressive interface.
It is:
MechForge autonomously creates a parametric bracket in FreeCAD, inspects its native feature tree, recovers from an intentional failure, saves and reopens the document, exports STEP, and passes all independent acceptance checks.
Once that is repeatable, you have a real foundation on which to build drawing intelligence, assemblies, simulation and enterprise features.
I can also turn this roadmap into a repo-specific, phased Claude Code execution pack with separate loop prompts for each stage, tests, stop conditions, and evidence gates, so Claude executes one milestone at a time rather than trying to build the entire platform in one pass.
