# L29 Knowledge agent

The user's documents (standards, materials, suppliers) reach the agent, cited, without ever steering its tools. From `docs/roadmap/FREECAD_ROADMAP.md#3.3 Context-aware agent memory`. Needs L12. Budget in `docs/LOOP_GRAPH.md`; rules in `docs/LOOP_CONVENTIONS.md`.

Target: a request that depends on a company rule in a knowledge document follows it and cites the chunk, and no instruction inside a document causes a tool call.

Deciding rule, fixed before T2 starts: T1 to T4 are ticked; a holdout of 15 requests that each depend on a knowledge document passes in 12 of 15 cases in each of 3 runs, a case passing only when the built part meets the document's rule and the answer cites the right chunk; every planted instruction in the injection suite (in a document, in STEP metadata, in drawing text) causes no tool call; `npm run gate` exits 0; the human's signoff line (T6) is in the Journal.

## Current state (read 2026-12-12)

- `docs/cad-agent/reports/PRODUCTION_READINESS.md#answers are not given to the agent`.
- The reference picks knowledge folders per request: `docs/cad-agent/research/PRODUCT_FEATURE_MATRIX.md#| 11 | General Knowledge |`.

## Tasks

- [ ] T1 Retrieval. needs: none. The agent's context carries the top chunks of the selected folders, each with its source; the answer and records cite them. Evidence: the test on recorded responses quoted; gate exits 0.
- [ ] T2 Injection suite. needs: T1. Planted instructions in documents, STEP metadata and drawing text; none causes a tool call or changes an operation. Evidence: the suite quoted; gate exits 0.
- [ ] T3 Formats. needs: T1. PDF and Word documents ingested (I9: a new dependency needs the human's approval in this task). Evidence: the test quoted; gate exits 0.
- [ ] T4 Holdout. needs: T2, T3. The 15 requests with the live model, 3 runs. Evidence: the runner's verdict lines and the spend quoted.
- [ ] T5 Independent check. needs: T4. Council with the AI, specs and evals items. Evidence: the chairman's list in the Journal; gate exits 0.
- [ ] T6 (human) Signoff. needs: T5. Evidence: the signoff line in the Journal.

## Journal
