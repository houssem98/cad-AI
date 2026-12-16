# Loop Graph

The driver prompt `CAD_AGENT_LOOP.md` (installed as `/cad-agent`) reads this file on every tick to decide which loop to work in. `scripts/graph-lint.mjs` runs first inside `npm run gate` and fails when a loop line, a ledger, or the diagram below disagree, or when any citation in these documents stops resolving.

Phases come from `docs/roadmap/MECAGENT_ROADMAP.md` (a frozen copy of the human's input); shared rules are in `docs/LOOP_CONVENTIONS.md`.

## Three nested loops

1. **Graph loop** (this file): picks the active loop.
2. **Task loop** (one ledger task per tick): failing check first, smallest change, focused test, full gate, local commit, journal.
3. **Verification loop** (each ledger's independent-check task): a council of models other than the maker attacks the work, at most 3 rounds of fixes, and a finding counts only as a reproducible failing test or a corrected row.

## Driver rules

1. The active loop is the first unticked loop below whose needs are all ticked.
2. In the active loop's ledger, take the first unticked task whose needs are all ticked and that is not marked (human).
3. If no such task exists in the active loop, try the next unticked loop whose needs are all ticked. If none has an agent task, stop and escalate, naming the (human) tasks that block.
4. The agent ticks a loop line only when the human's signoff line for that loop is in its Journal and `npm run gate` passes; the human never needs to tick it. (Reworded 2026-12-12 at the human's choice, to match how L11 and L12 were closed.) On 2026-12-16 the human delegated signoff ("can you male sign off automatically while i sleep", then "yes go ahead", then "keep signoff and extend delegation until i say stop"): the agent may write a (human) Signoff line itself, marked "signoff (delegated, not reviewed by the human)", only when the loop's independent check is ticked, every council item is reproduced or rejected with its reason, the gate passed that tick and spend is within the cap. The delegation covers no other (human) task (installs, seats, hosting, decisions, approvals) and nothing on the escalation list, and lasts until the human says stop; the human revokes a delegated signoff by reverting its commit, which unticks the loop.
5. A loop's budget is ticks (entries in its Journal) or spend, whichever runs out first. Model API spend for evals counts too; its cap is set in L2 T1. These are defaults, not cost estimates. Edit them here.
6. L9 waits on a licensed SolidWorks install (L9 T0, human). By rule 3 that wait never blocks L6 to L8.

## Loops

- [x] L0 Baseline. ledger: `docs/loops/L0_BASELINE.md` · needs: none. · budget 6 ticks or $8 · `docs/roadmap/MECAGENT_ROADMAP.md#PHASE 0 — ENVIRONMENT AND BASELINE AUDIT`
- [x] L1 Investigate. ledger: `docs/loops/L1_INVESTIGATE.md` · needs: L0. · budget 30 ticks or $40 · `docs/roadmap/MECAGENT_ROADMAP.md#PHASE 1 — MECAGENT PRODUCT INVESTIGATION`
- [x] L2 Architecture. ledger: `docs/loops/L2_ARCHITECTURE.md` · needs: L1. · budget 12 ticks or $15 · `docs/roadmap/MECAGENT_ROADMAP.md#PHASE 2 — TARGET ARCHITECTURE`
- [x] L3 Kernel. ledger: `docs/loops/L3_KERNEL.md` · needs: L2. · budget 20 ticks or $25 · `docs/roadmap/MECAGENT_ROADMAP.md#PHASE 4 — REAL CAD ADAPTER`
- [x] L4 Workspace. ledger: `docs/loops/L4_WORKSPACE.md` · needs: L2. · budget 20 ticks or $25 · `docs/roadmap/MECAGENT_ROADMAP.md#PHASE 3 — PREMIUM CAD DESKTOP EXPERIENCE`
- [x] L5 Agent. ledger: `docs/loops/L5_AGENT.md` · needs: L3, L4. · budget 30 ticks or $40 (25 until the human added 5 on 2026-11-12 for council fixes) · `docs/roadmap/MECAGENT_ROADMAP.md#PHASE 5 — AI CAD AGENT`
- [x] L6 Background. ledger: `docs/loops/L6_BACKGROUND.md` · needs: L5. · budget 25 ticks or $25 (20 until 2026-11-13, when council round 2's fixes and round 3 needed 5 more under the human's standing approval) · `docs/roadmap/MECAGENT_ROADMAP.md#PHASE 6 — BACKGROUND CAD TASK ENGINE`
- [x] L7 Intelligence. ledger: `docs/loops/L7_INTELLIGENCE.md` · needs: L5. · budget 35 ticks or $35 (25 until 2026-11-14, when T2's fresh holdout, T10, round 2 and its fixes needed 5 more under the human's standing approval; 30 until later that day, when the human added 5 more for round 2's fixes and round 3) · `docs/roadmap/MECAGENT_ROADMAP.md#PHASE 7 — ENGINEERING INTELLIGENCE`
- [x] L8 Release. ledger: `docs/loops/L8_RELEASE.md` · needs: L6, L7. · budget 25 ticks or $20 (15 until 2026-11-15, when T5's council and T7 needed 5 more under the human's standing approval; 20 until later that day, when the human added 5 more for round 1's fixes and T7) · `docs/roadmap/MECAGENT_ROADMAP.md#PHASE 8 — PRODUCTION READINESS`
- [ ] L9 SolidWorks. ledger: `docs/loops/L9_SOLIDWORKS.md` · needs: L5. · budget 15 ticks or $20 · `docs/roadmap/MECAGENT_ROADMAP.md#Milestone 1 Natural language → real CAD model → verified output`
- [x] L10 Truth. ledger: `docs/loops/L10_TRUTH.md` · needs: L8. · budget 30 ticks or $5 (10 until 2026-11-23, when T3 to T7 needed 5 more under the human's standing approval; 15 until later that day, when the human raised it to 20 for T6's council and fixes; 20 until T6's council confirmed 17 items, when 5 more came under the standing approval; 25 until the human asked for the removed screens back, labelled, when 5 more came under the standing approval) · `docs/roadmap/FREECAD_ROADMAP.md#Stage 0 — Engineering truth and stabilization`
- [x] L11 FreeCAD. ledger: `docs/loops/L11_FREECAD.md` · needs: L10. · budget 30 ticks or $10 · `docs/roadmap/FREECAD_ROADMAP.md#1.4 Native workflow #1: Mechanical mounting bracket`
- [x] L12 Native agent. ledger: `docs/loops/L12_NATIVE_AGENT.md` · needs: L11. · budget 20 ticks or $10 (15 until 2026-12-12, when T7's signoff found two faults, a units false positive and no FreeCAD viewport preview, and their fixes needed 5 more under the human's standing approval; $20 until the human halved it on 2026-11-23, L10 T1(d)) · `docs/roadmap/FREECAD_ROADMAP.md#3.2 Recovery agent`
- [x] L13 Design intent. ledger: `docs/loops/L13_DESIGN_INTENT.md` · needs: L11. · budget 12 ticks or $5 · `docs/roadmap/FREECAD_ROADMAP.md#2.3 Feature-tree reasoning`
- [x] L14 CADBench. ledger: `docs/loops/L14_CADBENCH.md` · needs: L12, L13. · budget 12 ticks or $15 ($30 until the human halved it on 2026-11-23, L10 T1(d)) · `docs/roadmap/FREECAD_ROADMAP.md#4. Build a benchmark that can actually beat MecAgent`
- [ ] L15 Assembly. ledger: `docs/loops/L15_ASSEMBLY.md` · needs: L14. · budget 12 ticks or $10 · `docs/roadmap/FREECAD_ROADMAP.md#4.2 Assembly intelligence`
- [ ] L16 FEM. ledger: `docs/loops/L16_FEM.md` · needs: L14. · budget 12 ticks or $5 · `docs/roadmap/FREECAD_ROADMAP.md#4.3 Engineering simulation`
- [ ] L17 TechDraw. ledger: `docs/loops/L17_TECHDRAW.md` · needs: L14. · budget 12 ticks or $10 · `docs/roadmap/FREECAD_ROADMAP.md#4.1 Drawing intelligence`
- [ ] L18 Feature ops. ledger: `docs/loops/L18_FEATURE_OPS.md` · needs: L14. · budget 25 ticks or $5 · `docs/roadmap/FREECAD_ROADMAP.md#2.1 Typed CAD IR`
- [ ] L19 Parameters. ledger: `docs/loops/L19_PARAMETERS.md` · needs: L18. · budget 15 ticks or $3 · `docs/roadmap/FREECAD_ROADMAP.md#2.2 Constraint solver intelligence`
- [ ] L20 Tree editing. ledger: `docs/loops/L20_TREE_EDITING.md` · needs: L13. · budget 12 ticks or $2 · `docs/roadmap/FREECAD_ROADMAP.md#2.3 Feature-tree reasoning`
- [ ] L21 Sheet metal. ledger: `docs/loops/L21_SHEET_METAL.md` · needs: L18. · budget 12 ticks or $2 · the reference's homepage, read 2026-12-12
- [ ] L22 Live session. ledger: `docs/loops/L22_LIVE_SESSION.md` · needs: L12. · budget 15 ticks or $3 · `docs/cad-agent/research/PRODUCT_FEATURE_MATRIX.md#| 2 | CAD document context |`
- [ ] L23 CATIA. ledger: `docs/loops/L23_CATIA.md` · needs: L18, L22. · budget 15 ticks or $3 · `docs/roadmap/FREECAD_ROADMAP.md#| CATIA V5 adapter | Missing | Enterprise adapter | P2 |`
- [ ] L24 Inventor. ledger: `docs/loops/L24_INVENTOR.md` · needs: L18, L22. · budget 15 ticks or $3 · `docs/roadmap/FREECAD_ROADMAP.md#| SolidWorks adapter | Missing | Native integration | P1 |`
- [ ] L25 Drawing vision. ledger: `docs/loops/L25_DRAWING_VISION.md` · needs: L17. · budget 20 ticks or $10 · `docs/roadmap/FREECAD_ROADMAP.md#| Drawing understanding | Partial | General drawing intelligence | P1 |`
- [ ] L26 STEP breadth. ledger: `docs/loops/L26_STEP_BREADTH.md` · needs: L18. · budget 15 ticks or $3 · `docs/roadmap/FREECAD_ROADMAP.md#| STEP reconstruction | Partial | Broader editable reconstruction | P1 |`
- [ ] L27 Cloud jobs. ledger: `docs/loops/L27_CLOUD_JOBS.md` · needs: L14. · budget 15 ticks or $3 · `docs/roadmap/FREECAD_ROADMAP.md#| Durable jobs | Implemented in code | Crash-safe production queue | P1 |`
- [ ] L28 Automations. ledger: `docs/loops/L28_AUTOMATIONS.md` · needs: L19. · budget 12 ticks or $3 · `docs/cad-agent/research/PRODUCT_FEATURE_MATRIX.md#| 9 | Macro generation |`
- [ ] L29 Knowledge agent. ledger: `docs/loops/L29_KNOWLEDGE_AGENT.md` · needs: L12. · budget 12 ticks or $5 · `docs/roadmap/FREECAD_ROADMAP.md#3.3 Context-aware agent memory`
- [ ] L30 Engineering checks. ledger: `docs/loops/L30_ENGINEERING_CHECKS.md` · needs: L15, L16. · budget 15 ticks or $2 · `docs/roadmap/FREECAD_ROADMAP.md#4.3 Engineering simulation`
- [ ] L31 Assembly motion. ledger: `docs/loops/L31_ASSEMBLY_MOTION.md` · needs: L15. · budget 15 ticks or $2 · `docs/roadmap/FREECAD_ROADMAP.md#4.2 Assembly intelligence`
- [ ] L32 Release. ledger: `docs/loops/L32_RELEASE.md` · needs: L14, L22, L27. · budget 15 ticks or $3 · `docs/roadmap/FREECAD_ROADMAP.md#5.3 Deployment`
- [ ] L33 Head-to-head. ledger: `docs/loops/L33_HEAD_TO_HEAD.md` · needs: L14. · budget 10 ticks or $10 · `docs/roadmap/FREECAD_ROADMAP.md#Fair comparison protocol`

One edge per line below; graph-lint compares these edges with the `needs:` above.

```mermaid
flowchart LR
  L0[L0 Baseline] --> L1[L1 Investigate]
  L1 --> L2[L2 Architecture]
  L2 --> L3[L3 Kernel]
  L2 --> L4[L4 Workspace]
  L3 --> L5[L5 Agent]
  L4 --> L5
  L5 --> L6[L6 Background]
  L5 --> L7[L7 Intelligence]
  L5 --> L9[L9 SolidWorks]
  L6 --> L8[L8 Release]
  L7 --> L8
  L8 --> L10[L10 Truth]
  L10 --> L11[L11 FreeCAD]
  L11 --> L12[L12 Native agent]
  L11 --> L13[L13 Design intent]
  L12 --> L14[L14 CADBench]
  L13 --> L14
  L14 --> L15[L15 Assembly]
  L14 --> L16[L16 FEM]
  L14 --> L17[L17 TechDraw]
  L14 --> L18[L18 Feature ops]
  L18 --> L19[L19 Parameters]
  L13 --> L20[L20 Tree editing]
  L18 --> L21[L21 Sheet metal]
  L12 --> L22[L22 Live session]
  L18 --> L23[L23 CATIA]
  L22 --> L23
  L18 --> L24[L24 Inventor]
  L22 --> L24
  L17 --> L25[L25 Drawing vision]
  L18 --> L26[L26 STEP breadth]
  L14 --> L27[L27 Cloud jobs]
  L19 --> L28[L28 Automations]
  L12 --> L29[L29 Knowledge agent]
  L15 --> L30[L30 Engineering checks]
  L16 --> L30
  L15 --> L31[L31 Assembly motion]
  L14 --> L32[L32 Release]
  L22 --> L32
  L27 --> L32
  L14 --> L33[L33 Head-to-head]
```

Parity program (added 2026-12-12 at the human's request, "create the rest of the loops to beat MecAgent"): L18 to L32 close the reference's feature gaps, and L33 measures the result under the roadmap's own rule, completed tasks and not feature counts (`docs/roadmap/FREECAD_ROADMAP.md#Compete on completed engineering tasks.`). FreeCAD stays the test host; every new operation lands on the kernel and FreeCAD as two witnesses, and each CAD host (L9 SolidWorks, L23 CATIA, L24 Inventor) ports the same adapter contract, live session included (L22, proven on the FreeCAD GUI first because it needs no licence). Human blockers: seats for L9, L23, L24 and L33; the sheet-metal add-on (L21); the vision model (L25); hosting (L27); signing and billing (L32).

FreeCAD program (added 2026-11-23 from `docs/roadmap/FREECAD_ROADMAP.md`, reasoning in `docs/roadmap/FREECAD_PROGRAM.md`): critical path L10 → L11 → L12 → L14. L13 fills L12's waits on human tasks. L15 to L17 add breadth only after L14 has measured the core, and each starts with a spike that may close it as UNSUPPORTED. L9 T0 is still a human task, so by rule 3 the driver passes over L9 to L10.

Critical path: L0 → L1 → L2 → L3 → L5 → L7 → L8. Ticks are sequential; branches matter because a loop waiting on a (human) task does not block its sibling (driver rule 3), so L4 work fills L3 waits and L6 fills L7 waits.

Why the kernel comes before SolidWorks: no CAD software is installed here (`docs/loops/L0_BASELINE.md#No CAD software`), and the roadmap's own rule is `docs/roadmap/MECAGENT_ROADMAP.md#If SolidWorks is unavailable, report BLOCKED and implement only the adapter contract and test doubles.` L3 proves geometry on a free headless kernel inside the gate; L9 ports the same adapter contract to SolidWorks once a license exists.
