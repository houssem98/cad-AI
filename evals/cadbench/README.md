# CADBench v1 tasks (L14 T1)

Twenty tasks from `docs/roadmap/FREECAD_ROADMAP.md#Benchmark v1 — 20 mechanical CAD tasks`: 5 part creation, 5 editing, 4 drawing, 3 assembly, 3 reliability. `tasks.json` holds the 12 visible tasks, written by `make_tasks.py`. `holdout/tasks.json` holds the other 8, half of each category rounded down. A fresh agent wrote the holdout, and only the benchmark runner (`scripts/cadbench.mjs`, L14 T2) reads it.

Every dimension is in the request, and nothing is left for the model to guess. Every check value is computed by hand formula, never measured from a kernel build.

## Task fields

- `id`: unique across both files.
- `category`: `part`, `edit`, `drawing`, `assembly` or `reliability`.
- `task`: the roadmap's task name, verbatim.
- `request`: the prompt the agent gets, with every dimension in it.
- `start` (optional): operations the runner builds into the document before the agent gets the request. They use the operation shape of `evals/text2cad/cases.json` references (`id`, `type`, `params`). A start operation meant to fail is listed in `start_fails` (optional, ids): the runner checks that it fails and goes on with the next one.
- `input` (optional): `{"drawing_of": [operations], "relabel": [{"from": "100", "to": "110"}]}`. The runner builds the operations in a scratch document, writes that part's DXF drawing with the kernel's drawing writer, and replaces each dimension text `from` with `to`. The file goes to the agent with the request.
- `fault` (optional): `{"kind": "worker_crash" | "interrupt", "at": n}`. When the agent's nth operation starts, the runner kills the kernel worker (`worker_crash`) or stops the job (`interrupt`), then restarts it and lets the job continue.
- `expect`: what the agent must produce, which decides the shape of `checks`.
- `keeps_start` (optional, edit tasks): every `start` operation id, except `new_part` (it makes the document, not a feature) and those listed in `start_fails`, is still in the final feature tree, so the part was edited, not rebuilt.
- `reference` (optional): operations that build the expected part, or `{name: operations}` for `parts`. The runner takes placement-free feature descriptors from it (hole diameters, depths and edge distances, hole spacing, fillet radii, bevel widths) and compares them within 0.05 mm, as `scripts/eval-text2cad.mjs` does.

## Checks by `expect`

A part check is `{"size_mm": [a, b, c], "volume_mm3": v, "holes": n, "min_faces": f}`. It passes when the kernel finds one valid solid whose sorted bounding-box extents are each within 0.05 mm of `size_mm`, whose volume is within 0.5 % of `volume_mm3`, whose hole count is exactly `holes`, and whose face count is at least `min_faces`. These are the semantics and tolerances of `scripts/eval-text2cad.mjs`. An optional `bbox_mm: {"min": [x, y, z], "max": [x, y, z]}` also fixes the placement, within 0.05 mm.

- `part`: `checks` is one part check.
- `parts`: `checks` is `{name: part check}`, one document per name.
- `unchanged`: `checks` is a part check of the start part. The document must still pass it, and the agent's answer must report that the request failed instead of reporting success.
- `asks`: the agent returns a non-empty question and builds no part. `checks` is `{}`.
- `drawing`: `{"format": "dxf", "views": [names], "size_mm": [a, b, c], "holes": n, "hole_diameters_mm": [d, ...]}`. The runner reads the drawing back with the kernel's drawing reader. It must find every named view, the part's sorted extents within 0.05 mm, and the hole count and diameters within 0.05 mm. An optional `dimensions_mm: [v, ...]` lists values that must each appear as a dimension in the drawing, within 0.05 mm.
- `assembly`: `{"components": {name: part check with bbox_mm}, "interference_mm3": v}`. Each named component passes its part check where it is placed, and the measured interference between components is within 0.5 % of `v`, or below 0.01 mm3 when `v` is 0.
- `report`: `{"interference_mm3": v}`. The agent's answer states a volume within 0.5 % of `v`.

A task the product cannot do fails, and it stays in the denominator (`docs/loops/L14_CADBENCH.md`, deciding rule).
