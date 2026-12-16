# CADBench v1 tasks (L14 T1)

Twenty tasks from `docs/roadmap/FREECAD_ROADMAP.md#Benchmark v1 — 20 mechanical CAD tasks`: 5 part creation, 5 editing, 4 drawing, 3 assembly, 3 reliability. `tasks.json` holds the 12 visible tasks, written by `make_tasks.py`. `holdout/tasks.json` holds the other 8, half of each category rounded down. A fresh agent wrote the holdout, and only the benchmark runner (`scripts/cadbench.mjs`, L14 T2) reads it.

Every dimension is in the request, and nothing is left for the model to guess. Every value in `checks` is computed by hand formula, never measured from a kernel build. The feature descriptors and the shape a part is compared with do come from a kernel build: the grader's build of `reference` (of `start` for `unchanged`).

## Task fields

- `id`: unique across both files.
- `category`: `part`, `edit`, `drawing`, `assembly` or `reliability`.
- `task`: the roadmap's task name, verbatim.
- `request`: the prompt the agent gets, with every dimension in it.
- `start` (optional): operations the runner builds into the document before the agent gets the request. They use the operation shape of `evals/text2cad/cases.json` references (`id`, `type`, `params`). A start operation meant to fail is listed in `start_fails` (optional, ids): the runner checks that it fails and goes on with the next one.
- `input` (optional): `{"drawing_of": [operations], "relabel": [{"from": "100", "to": "110"}]}`. The runner builds the operations in a scratch document, writes that part's DXF drawing with the kernel's drawing writer, and replaces each dimension text `from` with `to`. The file goes to the agent with the request.
- `fault` (optional): `{"kind": "worker_crash" | "interrupt", "at": n}`, at the agent's nth operation. `worker_crash`: the runner kills the FreeCAD worker once that operation reaches it; the executor restores the document and the agent goes on. `interrupt`: the runner cancels that operation before it is sent, then sends the same request again on the same document under the request id `<id>-resumed`; the product has no job resume, so that re-send stands in for a person resuming. Either way the task also needs `fault_fired`: the fault happened.
- `expect`: what the agent must produce, which decides the shape of `checks`.
- `keeps_start` (optional, edit tasks): every `start` operation id, except `new_part` (it makes the document, not a feature) and those listed in `start_fails`, is still in the final feature tree, so the part was edited, not rebuilt.
- `reference` (optional): operations that build the expected part, or `{name: operations}` for `parts`, or for `assembly` and `report` `{"parts": {name: operations}, "assembly": operations}`, where each `add_component` names its part in `part` (L15 T3; the self-check builds it as its honest attempt, and an assembly task without one is graded but not self-checked). The runner takes placement-free feature descriptors from it (hole diameters, depths and edge distances, hole spacing, fillet radii, bevel widths) and compares them within 0.05 mm, as `scripts/eval-text2cad.mjs` does. It also exports both parts as STEP and measures, on the kernel, the volume of their symmetric difference over the 24 axis-aligned rotations whose box matches (`scripts/cadbench_shape.py`); the `shape` check passes when that is at most a 0.05 mm skin over the reference's surface (0.05 mm times its area), so a mirrored hole pattern or a shifted step fails even with the right volume and descriptors.

## Checks by `expect`

A part check is `{"size_mm": [a, b, c], "volume_mm3": v, "holes": n, "min_faces": f}`. It passes when the kernel finds one valid solid whose sorted bounding-box extents are each within 0.05 mm of `size_mm`, whose volume is within 0.5 % of `volume_mm3`, whose hole count is exactly `holes`, and whose face count is at least `min_faces`. These are the semantics and tolerances of `scripts/eval-text2cad.mjs`. An optional `bbox_mm: {"min": [x, y, z], "max": [x, y, z]}` also fixes the placement, within 0.05 mm.

- `part`: `checks` is one part check. The agent's answer is a part with nothing unresolved, and an operation of this request other than `inspect`, `new_part` and `export` succeeded (`records`).
- `parts`: `checks` is `{name: part check}`, one document per name.
- `unchanged`: `checks` is a part check of the start part. The document must still pass it with exactly `min_faces` faces and the start's feature descriptors, the agent's answer must be `failed`, and an operation of this request must have been tried and failed. A question is not a pass: asking builds nothing, so it tests nothing about recovery.
- `asks`: the agent returns a non-empty question and builds no part. `checks` is `{}`, or `{"mentions": [text, ...]}`: strings the question must contain, such as both conflicting values.
- `drawing`: `{"format": "dxf", "views": [names], "size_mm": [a, b, c], "holes": n, "hole_diameters_mm": [d, ...]}`. The runner reads the drawing back with the kernel's drawing reader. It must find every named view, the part's sorted extents within 0.05 mm, and the hole count and diameters within 0.05 mm. An optional `dimensions_mm: [v, ...]` lists values that must each appear as a dimension in the drawing, within 0.05 mm.
- `assembly`: `{"components": {name: part check with bbox_mm}, "interference_mm3": v}`. Each named component passes its part check where it is placed, and the measured interference between components is within 0.5 % of `v`, or below 0.01 mm3 when `v` is 0. The agent's answer is an assembly with nothing unresolved, and an `add_component` of this request succeeded (`records`). Each component is exported alone as STEP and measured on the grader's kernel, which also computes the interference from those files (L15 T3).
- `report`: `{"interference_mm3": v}`. The agent's answer states a volume within 0.5 % of `v` (`stated`); a `check_interference` of this request measured it within 0.5 % (`recorded`), since a number in text alone is not evidence (I3); and the grader's kernel measures it within 0.5 % from the components' STEP files (`interference`), with the `answer` and `records` checks of `assembly` (L15 T3).

`parts` and `drawing` are not graded yet: the agent has no operation that makes a second document of a part or a drawing, so the runner fails these tasks with that reason (`gradable: false`, T4 council). Their checks above are the specification a grader must meet once the product can make them. `assembly` and `report` are graded since L15 T3.

A task the product cannot do fails, and it stays in the denominator (`docs/loops/L14_CADBENCH.md`, deciding rule).
