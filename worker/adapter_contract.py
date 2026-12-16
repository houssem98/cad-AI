import copy
import hashlib
from pathlib import Path

from operation_schema import DEFS, SCHEMA, validate_operation

TYPES = SCHEMA["properties"]["type"]["enum"]
EXPORT_FORMATS = DEFS["params"]["export"]["properties"]["format"]["enum"]
DOCUMENT_KINDS = {"part", "assembly"}  # the kinds the cases below build


def _mm(v):
    return {"value": v, "unit": "mm"}


def _op(n, kind, params):
    return {"id": "c%02d" % n, "target": {"document": "doc-contract"}, "type": kind, "params": params,
            "preconditions": [], "status": "pending", "result": None, "verification": None, "error": None}


# One run in order. An operation that creates a sketch, feature or artifact names it with its own id.
CASES = [
    _op(1, "new_part", {"name": "contract"}),
    _op(2, "sketch_rectangle", {"plane": "top", "width": _mm(40), "height": _mm(20)}),
    _op(3, "extrude", {"sketch": "c02", "depth": _mm(10)}),
    _op(4, "sketch_circle", {"plane": "top", "diameter": _mm(6)}),
    _op(5, "cut", {"sketch": "c04", "depth": _mm(5)}),
    _op(6, "hole", {"diameter": _mm(3), "positions": [{"x": _mm(10), "y": _mm(5)}], "through_all": True}),
    _op(7, "sketch_polyline", {"plane": "front", "points": [{"x": _mm(0), "y": _mm(0)}, {"x": _mm(5), "y": _mm(0)}, {"x": _mm(0), "y": _mm(5)}]}),
    _op(8, "fillet", {"edges": ["c03:edge:0"], "radius": _mm(1)}),
    _op(9, "chamfer", {"edges": ["c03:edge:1"], "distance": _mm(0.5)}),
    _op(10, "modify_dimension", {"parameter": "c03.depth", "value": _mm(12)}),
    _op(11, "assign_material", {"material": "aluminium_6061"}),
    _op(12, "inspect", {}),
    _op(13, "export", {"format": "step"}),
    _op(14, "export", {"format": "brep"}),
    {**_op(15, "import", {"artifact": "c13"}), "target": {"document": "doc-contract-copy"}},
    _op(16, "export", {"format": "fcstd"}),  # every export format the schema defines has a case (council C12)
    _op(17, "delete_feature", {"feature": "c07"}),  # a sketch nothing builds on (L13 T4)
    # An assembly of the part and its imported copy, both where they were built: they overlap wholly, so the measured
    # interference is the part's own volume (L15 T2).
    {**_op(18, "new_assembly", {"name": "contract assembly"}), "target": {"document": "doc-contract-asm"}},
    {**_op(19, "add_component", {"name": "first", "part": "doc-contract", "position": {"x": _mm(0), "y": _mm(0), "z": _mm(0)}}), "target": {"document": "doc-contract-asm"}},
    {**_op(20, "add_component", {"name": "second", "part": "doc-contract-copy", "position": {"x": _mm(0), "y": _mm(0), "z": _mm(0)}}), "target": {"document": "doc-contract-asm"}},
    {**_op(21, "check_interference", {}), "target": {"document": "doc-contract-asm"}},
    # A third copy 10 mm up, exported alone: the right component, where it is placed (L15 T3; L15 T4 C17)
    {**_op(22, "add_component", {"name": "third", "part": "doc-contract", "position": {"x": _mm(0), "y": _mm(0), "z": _mm(10)}}), "target": {"document": "doc-contract-asm"}},
    {**_op(23, "export", {"format": "step", "component": "third"}), "target": {"document": "doc-contract-asm"}},
    {**_op(24, "export", {"format": "fcstd"}), "target": {"document": "doc-contract-asm"}},  # an assembly as a native file (L15 T4 C9)
]


def check_adapter(adapter):
    """Every problem with the adapter, as text; an empty list means it meets the contract."""
    problems = []
    m = adapter.capabilities()
    for key in ("adapter", "version", "cad_version", "operations", "documents", "exports"):
        if key not in m:
            problems.append("manifest lacks %s" % key)
    ops = m.get("operations", {})
    for kind, claim in ops.items():
        if claim not in ("supported", "unsupported"):
            problems.append("manifest says %r for %s" % (claim, kind))
        elif claim == "supported" and kind not in TYPES:
            problems.append("manifest claims %s, which the schema does not define" % kind)
    problems += ["manifest claims export to %s, which the schema does not define" % f for f in m.get("exports", []) if f not in EXPORT_FORMATS]
    problems += ["manifest claims %s documents, which no contract case builds" % d for d in m.get("documents", []) if d not in DOCUMENT_KINDS]
    if m.get("exports") and ops.get("export") != "supported":
        problems.append("manifest lists export formats but marks export unsupported")
    if not adapter.health().get("ok"):
        problems.append("health() is not ok")
    exported = None  # an adapter imports a file path; the executor resolves artifact ids to paths before this point
    volume, low, components = None, None, 0  # the part's inspected volume and lowest z; components added so far
    for case in CASES:
        case = copy.deepcopy(case)
        if case["type"] == "import" and exported:
            case["params"]["artifact"] = exported
        claimed = ops.get(case["type"]) == "supported" and (case["type"] != "export" or case["params"]["format"] in m.get("exports", []))
        out = adapter.run(copy.deepcopy(case))
        if case["type"] == "export" and out.get("status") == "succeeded":
            exported = (out.get("result") or {}).get("path", exported)
        label = "%s %s" % (case["id"], case["type"])
        merged = {**case, **{k: out.get(k) for k in ("status", "result", "verification", "error")}}
        problems += ["%s: result breaks the schema at %s" % (label, path) for path, _ in validate_operation(merged)]
        if claimed and out.get("status") != "succeeded":
            problems.append("%s: claimed supported but returned %s" % (label, out.get("status")))
        if not claimed and (out.get("status") != "unsupported" or (out.get("error") or {}).get("code") != "unsupported"):
            problems.append("%s: not claimed but returned %s" % (label, out.get("status")))
        if claimed and case["type"] == "inspect" and out.get("verification") is None:
            problems.append("%s: returned no verification" % label)
        if claimed and case["type"] == "inspect" and out.get("verification"):
            volume, low = out["verification"]["volume_mm3"], out["verification"]["bbox_mm"]["min"]["z"]
        if claimed and case["type"] == "add_component" and out.get("status") == "succeeded":
            components += 1
            v = out.get("verification") or {}
            if not v.get("valid") or (v.get("counts") or {}).get("solids") != components or (out.get("result") or {}).get("components") != components:
                problems.append("%s: reported a component without a valid assembly of %d solids" % (label, components))
        if claimed and case["type"] == "check_interference" and out.get("status") == "succeeded":
            measured = (out.get("result") or {}).get("volume_mm3")
            if volume is None or measured is None or abs(measured - volume) > 1e-3 * volume:
                problems.append("%s: measured %s mm3 of interference, not the part's %s" % (label, measured, volume))
        if claimed and case["type"] == "export" and out.get("status") == "succeeded":
            r = out.get("result") or {}
            path = Path(r["path"]) if r.get("path") else None
            if not path or not path.is_file() or hashlib.sha256(path.read_bytes()).hexdigest() != r.get("sha256"):
                problems.append("%s: reported an export with no matching file" % label)
            if out.get("verification") is None:
                problems.append("%s: reported an export with no re-import measurement" % label)
        if claimed and case["type"] == "export" and case["params"].get("component") and out.get("status") == "succeeded":
            v = out.get("verification") or {}
            placed = ((v.get("bbox_mm") or {}).get("min") or {}).get("z")
            if (v.get("counts") or {}).get("solids") != 1 or volume is None or abs(v.get("volume_mm3", 0) - volume) > 1e-3 * volume \
                    or placed is None or abs(placed - (low + 10)) > 1e-6:
                problems.append("%s: exported component third is not one solid of the part's volume 10 mm above the part" % label)
        if claimed and case["type"] == "delete_feature" and out.get("status") == "succeeded":
            # a feature that is gone cannot be deleted again (L13 T5 C8)
            again = adapter.run({**copy.deepcopy(case), "id": case["id"] + "-again"})
            if (again.get("error") or {}).get("code") != "precondition_failed":
                problems.append("%s: reported a deletion, but deleting the same feature again returned %s" % (label, again.get("status")))
    return problems
