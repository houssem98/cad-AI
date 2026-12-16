"""L11 T1: the FreeCAD adapter, driven through the real worker running in FreeCAD's own Python."""
import hashlib
import json
import os
import re
import subprocess
import zipfile
from pathlib import Path

from adapter import Adapter
from adapter_contract import check_adapter
from adapter_kernel import KernelAdapter

WORKER = Path(__file__).parent / "main.py"


class WorkerProxy(Adapter):
    """An adapter that forwards each call to a worker process over its stdio protocol."""

    def __init__(self, python, artifacts=None):
        extra = ["--artifacts", artifacts] if artifacts else []
        self.proc = subprocess.Popen([python, str(WORKER), "--adapter", "freecad", *extra], stdin=subprocess.PIPE,
                                     stdout=subprocess.PIPE, text=True, encoding="utf-8")

    def _ask(self, msg):
        self.proc.stdin.write(json.dumps(msg) + "\n")
        self.proc.stdin.flush()
        line = self.proc.stdout.readline()
        assert line, "the FreeCAD worker exited (exit code %s)" % self.proc.poll()
        return json.loads(line)

    def health(self):
        return self._ask({"kind": "health"})

    def capabilities(self):
        return self._ask({"kind": "capabilities"})["manifest"]

    def run(self, op):
        r = self._ask({"kind": "op", "operation": op})
        return {k: r.get(k) for k in ("status", "result", "verification", "error")}

    def save(self, document, path):
        return self._ask({"kind": "save", "document": document, "path": path})

    def load(self, document, path):
        return self._ask({"kind": "load", "document": document, "path": path})

    def tree(self, document):
        return self._ask({"kind": "tree", "document": document})

    def tessellate(self, document):
        return self._ask({"kind": "tessellate", "document": document})

    def close(self):
        self.proc.stdin.close()
        self.proc.wait(30)


def freecad_python():
    path = os.environ.get("FREECAD_PYTHON")
    assert path, "set FREECAD_PYTHON to FreeCAD's bundled python.exe (L11 T1); this test fails rather than skips"
    return path


CLAIMED = {"new_part", "sketch_rectangle", "sketch_circle", "sketch_polyline", "extrude", "inspect",  # since L11 T2
           "cut", "hole",  # since L11 T3
           "fillet", "chamfer", "modify_dimension",  # since L11 T4
           "assign_material", "export", "import",  # since L11 T5
           "delete_feature",  # since L13 T4
           "new_assembly", "add_component", "check_interference"}  # since L15 T2: every operation the schema defines


def test_the_freecad_worker_reports_its_version_and_meets_the_contract_claiming_only_what_it_builds(tmp_path):
    w = WorkerProxy(freecad_python(), str(tmp_path))
    try:
        h = w.health()
        assert h["ok"] and h["cad_version"].startswith("FreeCAD 1.1."), h
        m = w.capabilities()
        assert m["adapter"] == "freecad" and m["cad_version"] == h["cad_version"], m
        assert {t for t, c in m["operations"].items() if c == "supported"} == CLAIMED, m
        assert m["exports"] == ["brep", "fcstd", "step"] and m["documents"] == ["part", "assembly"], m
        assert check_adapter(w) == []
    finally:
        w.close()


def mm(v):
    return {"value": v, "unit": "mm"}


def op(doc, n, kind, params):
    return {"id": "%s-%d" % (doc, n), "target": {"document": doc}, "type": kind, "params": params, "preconditions": [],
            "status": "pending", "result": None, "verification": None, "error": None}


def build(adapter, doc, steps):
    """new_part, a sketch and its extrude; returns the inspection's verification."""
    outs = [adapter.run(op(doc, 0, "new_part", {"name": doc}))]
    outs += [adapter.run(op(doc, n + 1, kind, {**p, "sketch": "%s-1" % doc} if kind == "extrude" else p)) for n, (kind, p) in enumerate(steps)]
    assert [o["status"] for o in outs] == ["succeeded"] * len(outs), outs
    return adapter.run(op(doc, 9, "inspect", {}))["verification"]


# Each plane, each sketch kind and each extrude direction; the kernel adapter is the second witness (L11 T2).
SHAPES = {
    "plate": [("sketch_rectangle", {"plane": "top", "width": mm(40), "height": mm(20), "center": {"x": mm(30), "y": mm(5)}}),
              ("extrude", {"depth": mm(10)})],
    "rod": [("sketch_circle", {"plane": "front", "diameter": mm(12), "center": {"x": mm(5), "y": mm(3)}}),
            ("extrude", {"depth": mm(25), "direction": "reverse"})],
    "wedge": [("sketch_polyline", {"plane": "right", "offset": mm(4), "points": [{"x": mm(0), "y": mm(0)}, {"x": mm(0), "y": mm(15)}, {"x": mm(20), "y": mm(0)}]}),
              ("extrude", {"depth": mm(6), "direction": "mid_plane"})],
    # a polyline that repeats its first point to close itself, which the kernel builds (council C9)
    "closed": [("sketch_polyline", {"plane": "top", "points": [{"x": mm(x), "y": mm(y)} for x, y in ((0, 0), (5, 0), (0, 5), (0, 0))]}),
               ("extrude", {"depth": mm(3)})],
}


def test_each_sketch_and_extrude_builds_the_solid_the_kernel_builds():
    from adapter_kernel import KernelAdapter
    w, k = WorkerProxy(freecad_python()), KernelAdapter()
    try:
        for doc, steps in SHAPES.items():
            got, want = build(w, doc, steps), build(k, doc, steps)
            assert got["valid"] and abs(got["volume_mm3"] - want["volume_mm3"]) <= 1e-6 * want["volume_mm3"], (doc, got, want)
            for end in ("min", "max"):
                assert all(abs(got["bbox_mm"][end][a] - want["bbox_mm"][end][a]) <= 1e-6 for a in "xyz"), (doc, got, want)
            assert got["counts"] == want["counts"], (doc, got, want)
    finally:
        w.close()


def test_a_failed_extrude_leaves_the_document_as_it_was():
    w = WorkerProxy(freecad_python())
    try:
        before = build(w, "plate", SHAPES["plate"])
        bowtie = {"plane": "top", "points": [{"x": mm(0), "y": mm(0)}, {"x": mm(10), "y": mm(10)}, {"x": mm(10), "y": mm(0)}, {"x": mm(0), "y": mm(10)}]}
        assert w.run(op("plate", 5, "sketch_polyline", bowtie))["status"] == "succeeded"
        out = w.run(op("plate", 6, "extrude", {"sketch": "plate-5", "depth": mm(3)}))
        assert out["status"] == "failed" and out["error"]["code"] == "kernel_error", out
        after = w.run(op("plate", 10, "inspect", {}))
        assert after["verification"] == before and "plate-6" not in after["result"]["features"], after
    finally:
        w.close()


def inspected(adapter, doc, steps):
    """new_part, then each step as <doc>-1, <doc>-2, ...; returns the inspection."""
    outs = [adapter.run(op(doc, 0, "new_part", {"name": doc}))]
    outs += [adapter.run(op(doc, n + 1, kind, p)) for n, (kind, p) in enumerate(steps)]
    assert [o["status"] for o in outs] == ["succeeded"] * len(outs), outs
    return adapter.run(op(doc, 99, "inspect", {}))


def run_steps(adapter, doc, steps):
    return inspected(adapter, doc, steps)["verification"]


def plate(doc):
    return [("sketch_rectangle", {"plane": "top", "width": mm(40), "height": mm(20)}), ("extrude", {"sketch": "%s-1" % doc, "depth": mm(10)})]


# Cuts and holes, blind and through; the kernel adapter is the second witness (L11 T3).
CUTS = {
    "pocket": plate("pocket") + [("sketch_circle", {"plane": "top", "offset": mm(6), "diameter": mm(8)}),
                                 ("cut", {"sketch": "pocket-3", "depth": mm(4)})],
    "slot": plate("slot") + [("sketch_circle", {"plane": "top", "diameter": mm(6), "center": {"x": mm(5), "y": mm(0)}}),
                             ("cut", {"sketch": "slot-3", "depth": mm(1), "through_all": True})],
    "drilled": plate("drilled") + [("hole", {"diameter": mm(3.3), "through_all": True,
                                             "positions": [{"x": mm(-10), "y": mm(0)}, {"x": mm(10), "y": mm(5)}]})],
    "blind": plate("blind") + [("hole", {"diameter": mm(5), "depth": mm(4), "positions": [{"x": mm(0), "y": mm(0)}]})],
}


def test_each_cut_and_hole_removes_what_the_kernel_removes():
    from adapter_kernel import KernelAdapter
    w, k = WorkerProxy(freecad_python()), KernelAdapter()
    try:
        for doc, steps in CUTS.items():
            got, want = run_steps(w, doc, steps), run_steps(k, doc, steps)
            assert got["valid"] and abs(got["volume_mm3"] - want["volume_mm3"]) <= 1e-6 * want["volume_mm3"], (doc, got, want)
            for end in ("min", "max"):
                assert all(abs(got["bbox_mm"][end][a] - want["bbox_mm"][end][a]) <= 1e-6 for a in "xyz"), (doc, got, want)
            assert got["counts"] == want["counts"], (doc, got, want)
    finally:
        w.close()


def test_a_cut_or_hole_that_removes_nothing_fails_and_changes_nothing():
    w = WorkerProxy(freecad_python())
    try:
        before = run_steps(w, "p", plate("p"))
        w.run(op("p", 3, "sketch_circle", {"plane": "top", "diameter": mm(4), "center": {"x": mm(100), "y": mm(0)}}))
        missed = w.run(op("p", 4, "cut", {"sketch": "p-3", "depth": mm(1), "through_all": True}))
        assert missed["status"] == "failed" and missed["error"]["code"] == "verification_failed", missed
        wide = w.run(op("p", 5, "hole", {"diameter": mm(3), "through_all": True, "positions": [{"x": mm(0), "y": mm(0)}, {"x": mm(100), "y": mm(0)}]}))
        assert wide["status"] == "failed" and wide["error"]["code"] == "verification_failed" and "(100, 0)" in wide["error"]["message"], wide
        neither = w.run(op("p", 6, "hole", {"diameter": mm(3), "positions": [{"x": mm(0), "y": mm(0)}]}))
        assert neither["status"] == "failed" and neither["error"]["code"] == "precondition_failed", neither
        # the second of two holes at one place removes nothing, as the kernel finds (council C2)
        twice = w.run(op("p", 7, "hole", {"diameter": mm(3), "through_all": True, "positions": [{"x": mm(5), "y": mm(0)}, {"x": mm(5), "y": mm(0)}]}))
        assert twice["status"] == "failed" and twice["error"]["code"] == "verification_failed" and "(5, 0)" in twice["error"]["message"], twice
        after = w.run(op("p", 99, "inspect", {}))
        assert after["verification"] == before and not {"p-4", "p-5", "p-6", "p-7"} & set(after["result"]["features"]), after
    finally:
        w.close()


# Fillets, chamfers and changed dimensions, with edges named as the kernel adapter names them (<feature>:edge:<n>);
# the kernel adapter is the second witness (L11 T4). "taller" is the contract's run: a pocket and a hole, a fillet and a
# chamfer on the plate's own edges, then the plate made taller, which in FreeCAD left a chamfer silently stale (L11 T1).
EDGES = {
    "rounded": plate("rounded") + [("fillet", {"edges": ["rounded-2:edge:0", "rounded-2:edge:3"], "radius": mm(2)})],
    "bevelled": plate("bevelled") + [("chamfer", {"edges": ["bevelled-2:edge:2"], "distance": mm(1)})],
    "taller": plate("taller") + [("sketch_circle", {"plane": "top", "diameter": mm(6)}), ("cut", {"sketch": "taller-3", "depth": mm(5)}),
                                 ("hole", {"diameter": mm(3), "positions": [{"x": mm(10), "y": mm(5)}], "through_all": True}),
                                 ("fillet", {"edges": ["taller-2:edge:0"], "radius": mm(1)}),
                                 ("chamfer", {"edges": ["taller-2:edge:1"], "distance": mm(0.5)}),
                                 ("modify_dimension", {"parameter": "taller-2.depth", "value": mm(12)})],
    "wider": plate("wider") + [("hole", {"diameter": mm(4), "depth": mm(3), "positions": [{"x": mm(15), "y": mm(0)}]}),
                               ("fillet", {"edges": ["wider-2:edge:2"], "radius": mm(1.5)}),
                               ("modify_dimension", {"parameter": "wider-1.width", "value": mm(50)})],
}


def test_each_fillet_chamfer_and_change_matches_the_kernel_and_names_edges_alike():
    from adapter_kernel import KernelAdapter
    w, k = WorkerProxy(freecad_python()), KernelAdapter()
    try:
        for doc, steps in EDGES.items():
            got, want = inspected(w, doc, steps), inspected(k, doc, steps)
            g, x = got["verification"], want["verification"]
            assert g["valid"] and abs(g["volume_mm3"] - x["volume_mm3"]) <= 1e-6 * x["volume_mm3"], (doc, g, x)
            for end in ("min", "max"):
                assert all(abs(g["bbox_mm"][end][a] - x["bbox_mm"][end][a]) <= 1e-6 for a in "xyz"), (doc, g, x)
            assert g["counts"] == x["counts"], (doc, g, x)
            assert got["result"]["edges"] == want["result"]["edges"], doc
    finally:
        w.close()


def test_the_inspection_measures_holes_rounds_and_bevels_as_the_kernel_does():
    """L12 T2 finding: the drawing check and the text-to-CAD eval grade hole_list, rounds and bevels, which FreeCAD's inspection lacked."""
    from adapter_kernel import KernelAdapter
    w, k = WorkerProxy(freecad_python()), KernelAdapter()
    keys = ("holes", "hole_list", "rounds", "bevels")
    try:
        for doc, steps in {**CUTS, **EDGES}.items():
            got, want = inspected(w, doc, steps)["result"], inspected(k, doc, steps)["result"]
            assert {key: got.get(key) for key in keys} == {key: want[key] for key in keys}, doc
    finally:
        w.close()


def test_a_bad_edge_fillet_or_change_fails_and_changes_nothing():
    w = WorkerProxy(freecad_python())
    try:
        before = inspected(w, "q", plate("q") + [("hole", {"diameter": mm(3), "through_all": True, "positions": [{"x": mm(18), "y": mm(0)}]})])
        bad = {"unknown_edge": ("fillet", {"edges": ["q-2:edge:99"], "radius": mm(1)}),
               "sketch_edge": ("fillet", {"edges": ["q-1:edge:0"], "radius": mm(1)}),
               "too_big": ("fillet", {"edges": ["q-2:edge:0"], "radius": mm(30)}),
               "no_parameter": ("modify_dimension", {"parameter": "q-2.nothing", "value": mm(5)}),
               "hole_left_off": ("modify_dimension", {"parameter": "q-1.width", "value": mm(30)})}
        outs = {name: w.run(op("q", 10 + n, kind, p)) for n, (name, (kind, p)) in enumerate(bad.items())}
        codes = {name: (o["status"], o["error"]["code"]) for name, o in outs.items()}
        assert codes == {"unknown_edge": ("failed", "precondition_failed"), "sketch_edge": ("failed", "precondition_failed"),
                         "too_big": ("failed", "kernel_error"), "no_parameter": ("failed", "precondition_failed"),
                         "hole_left_off": ("failed", "verification_failed")}, outs
        assert "(18, 0)" in outs["hole_left_off"]["error"]["message"], outs
        assert outs["too_big"]["error"]["message"].endswith("invalid: BRep_API: command not done"), outs  # FreeCAD's own reason (L12 T3)
        after = w.run(op("q", 99, "inspect", {}))
        assert after["verification"] == before["verification"] and after["result"]["edges"] == before["result"]["edges"], after
        assert not {"q-%d" % n for n in range(10, 15)} & set(after["result"]["features"]), after
    finally:
        w.close()


def test_an_export_carries_a_reimport_the_kernel_confirms_and_an_import_builds_on(tmp_path):
    """STEP and BREP from FreeCAD, each read back by FreeCAD (the export's own measurement) and by the kernel adapter (a
    second witness); then the STEP imported into both adapters, filleted on a named edge and drilled (L11 T5)."""
    from adapter_kernel import KernelAdapter, _read, _verification as kernel_measure
    w, k = WorkerProxy(freecad_python(), str(tmp_path)), KernelAdapter(artifact_dir=str(tmp_path))
    try:
        made = inspected(w, "taller", EDGES["taller"])
        mat = w.run(op("taller", 19, "assign_material", {"material": "aluminium_6061"}))
        assert mat["status"] == "succeeded" and mat["result"]["freecad_material"] == "Aluminum-6061-T6", mat
        assert w.run(op("taller", 98, "inspect", {}))["result"]["material"] == "aluminium_6061"
        paths = {}
        for n, fmt in enumerate(("step", "brep")):
            out = w.run(op("taller", 20 + n, "export", {"format": fmt}))
            r, back, want = out["result"], out["verification"], made["verification"]
            assert out["status"] == "succeeded" and r["format"] == fmt and r["path"].endswith("." + fmt), out
            assert hashlib.sha256(Path(r["path"]).read_bytes()).hexdigest() == r["sha256"] and r["bytes"] > 0, out
            assert abs(back["volume_mm3"] - want["volume_mm3"]) <= 1e-4 * want["volume_mm3"] and back["counts"]["solids"] == 1, (fmt, back, want)
            seen = kernel_measure(_read(r["path"]))
            assert abs(seen["volume_mm3"] - want["volume_mm3"]) <= 1e-4 * want["volume_mm3"] and seen["counts"]["solids"] == 1, (fmt, seen, want)
            paths[fmt] = r["path"]

        def chain(a):
            outs = [a.run(op("imp", 0, "import", {"artifact": paths["step"]}))]
            first = a.run(op("imp", 98, "inspect", {}))
            corner = next(e["name"] for e in first["result"]["edges"] if e["center"] == [20, 10, 6])  # a plain 12 mm corner
            outs += [a.run(op("imp", 1, "fillet", {"edges": [corner], "radius": mm(2)})),
                     a.run(op("imp", 2, "hole", {"diameter": mm(3), "through_all": True, "positions": [{"x": mm(-10), "y": mm(-5)}]}))]
            assert [o["status"] for o in outs] == ["succeeded"] * 3, outs
            return first, a.run(op("imp", 99, "inspect", {}))
        (g0, g), (x0, x) = chain(w), chain(k)
        assert g0["result"]["edges"] == x0["result"]["edges"] and g["result"]["edges"] == x["result"]["edges"]
        g, x = g["verification"], x["verification"]
        assert g["valid"] and abs(g["volume_mm3"] - x["volume_mm3"]) <= 1e-6 * x["volume_mm3"] and g["counts"] == x["counts"], (g, x)
        assert x["volume_mm3"] < made["verification"]["volume_mm3"], (x, made)
    finally:
        w.close()


def test_a_bad_export_or_import_fails_and_makes_no_document(tmp_path):
    w = WorkerProxy(freecad_python(), str(tmp_path))
    try:
        assert w.run(op("e", 0, "new_part", {"name": "e"}))["status"] == "succeeded"
        junk = tmp_path / "junk.step"
        junk.write_text("ISO-10303-21;\nnot a step file\n", encoding="ascii")
        outs = {"empty": w.run(op("e", 1, "export", {"format": "step"})),
                "broken": w.run(op("j", 0, "import", {"artifact": str(junk)})),
                "taken": w.run(op("e", 2, "import", {"artifact": str(junk)}))}
        codes = {name: (o["status"], o["error"]["code"]) for name, o in outs.items()}
        assert codes == {"empty": ("failed", "precondition_failed"), "broken": ("failed", "kernel_error"),
                         "taken": ("failed", "precondition_failed")}, outs
        assert w.run(op("j", 1, "inspect", {}))["result"]["features"] == [], "a failed import left a document"
        unknown = w.run(op("e", 3, "assign_material", {"material": "unobtainium"}))
        assert unknown["status"] == "succeeded" and unknown["result"]["freecad_material"] is None, unknown
    finally:
        w.close()


def test_a_part_saved_as_fcstd_reopens_in_a_new_worker_inspected_alike_and_still_changeable(tmp_path):
    """L11 T6: the checkpoint is a native FreeCAD file. The worker that wrote it is closed; a new one reopens and recomputes
    it, inspects it identically, and can still change a dimension, because each object's operation travels in the file."""
    from adapter_kernel import KernelAdapter
    steps = EDGES["taller"] + [("assign_material", {"material": "aluminium_6061"})]
    taller = [("modify_dimension", {"parameter": "taller-2.depth", "value": mm(14)})]
    path = str(tmp_path / "taller.ckpt")
    w = WorkerProxy(freecad_python(), str(tmp_path))
    try:
        before = inspected(w, "taller", steps)
        assert w.save("taller", path) == {"kind": "saved"}
        native = w.run(op("taller", 30, "export", {"format": "fcstd"}))
    finally:
        w.close()
    assert zipfile.is_zipfile(path) and "Document.xml" in zipfile.ZipFile(path).namelist()
    want = before["verification"]["volume_mm3"]
    assert native["status"] == "succeeded" and native["result"]["path"].endswith(".fcstd") and zipfile.is_zipfile(native["result"]["path"]), native
    assert abs(native["verification"]["volume_mm3"] - want) <= 1e-4 * want, native
    w = WorkerProxy(freecad_python(), str(tmp_path))
    try:
        assert w.load("taller", path) == {"kind": "loaded"}
        again = w.run(op("taller", 99, "inspect", {}))
        box = lambda i: [i["verification"]["bbox_mm"][e][a] for e in ("min", "max") for a in "xyz"]  # noqa: E731
        no_box = lambda i: {**i, "verification": {**i["verification"], "bbox_mm": None}}  # noqa: E731
        # Identical, but for the box's floating noise at zero (z min -1.9e-16 before, -4.4e-16 after reopening).
        assert no_box(again) == no_box(before) and all(abs(p - q) <= 1e-9 for p, q in zip(box(again), box(before))), (again, before)
        changed = w.run(op("taller", 40, "modify_dimension", taller[0][1]))
        assert changed["status"] == "succeeded", changed
        got = w.run(op("taller", 99, "inspect", {}))
        x = inspected(KernelAdapter(), "taller", steps + taller)
        g, x = got["verification"], x["verification"]
        assert abs(g["bbox_mm"]["max"]["z"] - 14) <= 1e-6 and abs(g["volume_mm3"] - x["volume_mm3"]) <= 1e-6 * x["volume_mm3"] and g["counts"] == x["counts"], (g, x)
        assert w.load("taller", None) == {"kind": "loaded"}
        assert w.run(op("taller", 98, "inspect", {}))["result"]["features"] == []
    finally:
        w.close()


# The fixed bracket's operations up to its holes (L11 ledger); its fillet's edges are chosen from the inspection.
BRACKET = [("sketch_rectangle", {"plane": "top", "width": mm(80), "height": mm(50), "center": {"x": mm(40), "y": mm(25)}}),
           ("extrude", {"sketch": "bracket-1", "depth": mm(6)}),
           ("sketch_rectangle", {"plane": "top", "offset": mm(6), "width": mm(6), "height": mm(50), "center": {"x": mm(3), "y": mm(25)}}),
           ("extrude", {"sketch": "bracket-3", "depth": mm(44)}),
           ("hole", {"diameter": mm(6.6), "through_all": True, "positions": [{"x": mm(x), "y": mm(y)} for x in (20, 60) for y in (12.5, 37.5)]})]
BRACKET_TREE = [  # each object the Body builds from, in order, with the objects it reads (L11 T7)
    {"name": "bracket-1", "type": "Sketcher::SketchObject", "depends_on": [], "constraints": 12, "dof": 0},
    {"name": "bracket-2", "type": "PartDesign::Pad", "depends_on": ["bracket-1"]},
    {"name": "bracket-3", "type": "Sketcher::SketchObject", "depends_on": [], "constraints": 12, "dof": 0},
    {"name": "bracket-4", "type": "PartDesign::Pad", "depends_on": ["bracket-2", "bracket-3"]},
    {"name": "bracket-5 centres", "type": "Sketcher::SketchObject", "depends_on": [], "constraints": 12, "dof": 0},
    {"name": "bracket-5", "type": "PartDesign::Hole", "depends_on": ["bracket-4", "bracket-5 centres"]},
    {"name": "bracket-6", "type": "PartDesign::Fillet", "depends_on": ["bracket-5"]},
]


def test_the_feature_tree_is_read_from_freecads_document_with_its_dependency_edges():
    w = WorkerProxy(freecad_python())
    try:
        edges = inspected(w, "bracket", BRACKET)["result"]["edges"]
        outer = [e["name"] for e in edges if e["center"][0] == 80 and e.get("direction") == [0, 0, 1]]
        assert len(outer) == 2, edges
        assert w.run(op("bracket", 6, "fillet", {"edges": outer, "radius": mm(5)}))["status"] == "succeeded"
        assert w.run(op("bracket", 7, "assign_material", {"material": "aluminium_6061"}))["status"] == "succeeded"
        tree = w.tree("bracket")
        assert tree["status"] == "succeeded" and tree["tree"] == BRACKET_TREE, tree
        nope = w.tree("nope")
        assert (nope["status"], nope["error"]["code"]) == ("failed", "precondition_failed"), nope
    finally:
        w.close()


def glb_extents(glb):
    """The sorted spans of a GLB's position accessors, in its own unit; glTF's axes differ from FreeCAD's, the spans do not."""
    import base64
    import struct
    data = base64.b64decode(glb)
    assert data[:4] == b"glTF", data[:4]
    n = struct.unpack("<I", data[12:16])[0]
    gltf = json.loads(data[20:20 + n])
    pos = [gltf["accessors"][p["attributes"]["POSITION"]] for m in gltf["meshes"] for p in m["primitives"]]
    assert pos and all(a["count"] > 0 for a in pos), gltf
    return sorted(max(a["max"][i] for a in pos) - min(a["min"][i] for a in pos) for i in range(3))


def test_the_viewport_preview_is_freecads_mesh_of_the_solid_and_a_document_without_one_has_none():
    """L12 T7: the human's bracket built in FreeCAD showed "this adapter has no preview mesh" in the viewport."""
    w = WorkerProxy(freecad_python())
    try:
        inspected(w, "bracket", BRACKET)
        r = w.tessellate("bracket")
        assert r["status"] == "succeeded" and r["bytes"] > 0, {k: v for k, v in r.items() if k != "glb"}
        spans = glb_extents(r["glb"])
        spans = [s * (1000 if spans[-1] < 1 else 1) for s in spans]  # glTF's unit is the metre
        assert all(abs(s - g) <= 1e-3 for s, g in zip(spans, [50, 50, 80])), spans
        assert w.run(op("empty", 0, "new_part", {"name": "empty"}))["status"] == "succeeded"
        for doc in ("empty", "nope"):
            r = w.tessellate(doc)
            assert (r["status"], r["error"]["code"]) == ("failed", "precondition_failed"), r
    finally:
        w.close()


PLANTED = """
import json
from adapter_freecad import FreeCADAdapter
import FreeCAD as App, Part
mm = lambda v: {"value": v, "unit": "mm"}
op = lambda n, kind, p: {"id": "p-%d" % n, "target": {"document": "p"}, "type": kind, "params": p, "preconditions": [],
                         "status": "pending", "result": None, "verification": None, "error": None}
a = FreeCADAdapter()
outs = [a.run(op(0, "new_part", {"name": "p"})), a.run(op(1, "sketch_rectangle", {"plane": "top", "width": mm(40), "height": mm(20)})),
        a.run(op(2, "extrude", {"sketch": "p-1", "depth": mm(10)})), a.run(op(3, "sketch_circle", {"plane": "top", "diameter": mm(6)}))]
assert [o["status"] for o in outs] == ["succeeded"] * 4, outs
a.docs["p"]["objects"]["p-3"].addGeometry(Part.LineSegment(App.Vector(0, 30, 0), App.Vector(10, 40, 0)), False)  # planted: a free line
a.docs["p"]["doc"].recompute()
print(json.dumps(a.inspect_feature_tree("p")["tree"]))
"""


def test_every_sketch_the_adapter_makes_is_fully_constrained_and_a_planted_free_line_is_not():
    """L11 T8: each sketch reports its constraint count and remaining degrees of freedom from FreeCAD's solver."""
    shapes = {d: [(k, {**p, "sketch": "%s-1" % d} if k == "extrude" else p) for k, p in steps] for d, steps in SHAPES.items()}
    w = WorkerProxy(freecad_python())
    try:
        for doc, steps in {**shapes, "wider": EDGES["wider"], "bracket": BRACKET}.items():
            inspected(w, doc, steps)
            sketches = [n for n in w.tree(doc)["tree"] if n["type"] == "Sketcher::SketchObject"]
            assert sketches and all(n["dof"] == 0 and n["constraints"] > 0 for n in sketches), (doc, sketches)
    finally:
        w.close()
    out = subprocess.run([freecad_python(), "-c", PLANTED], cwd=Path(__file__).parent, capture_output=True, text=True, timeout=120)
    assert out.returncode == 0, out.stderr
    nodes = {n["name"]: n for n in json.loads(out.stdout.strip().splitlines()[-1])}
    assert (nodes["p-1"]["dof"], nodes["p-1"]["constraints"]) == (0, 12), nodes
    assert nodes["p-3"]["dof"] == 4 and nodes["p-3"]["constraints"] == 3, nodes  # the circle is fixed; the planted line is not


def test_a_checkpoint_reopens_rebuilt_from_its_parameters_with_its_sketches_solved_again(tmp_path):
    """Council C1 and C8: FreeCAD opens a file with every object up to date and its stored shape, so a reopened checkpoint
    must be rebuilt from its parameters: a pad lengthened in the file's own Document.xml comes back taller, and a sketch
    comes back with the degrees of freedom FreeCAD's solver finds."""
    path = tmp_path / "p.ckpt"
    w = WorkerProxy(freecad_python())
    try:
        assert abs(run_steps(w, "p", plate("p"))["volume_mm3"] - 8000) <= 1e-6 * 8000
        assert w.save("p", str(path)) == {"kind": "saved"}
    finally:
        w.close()
    with zipfile.ZipFile(path) as z:
        files = {n: z.read(n) for n in z.namelist()}
    xml, n = re.subn(r'(<Property name="Length" type="App::PropertyLength">\s*<Float value=")10\.0+"', r'\g<1>30"', files["Document.xml"].decode())
    assert n == 1, "the pad's length is not in Document.xml"
    with zipfile.ZipFile(path, "w") as z:
        for name, data in {**files, "Document.xml": xml.encode()}.items():
            z.writestr(name, data)
    w = WorkerProxy(freecad_python())
    try:
        assert w.load("p", str(path)) == {"kind": "loaded"}
        v = w.run(op("p", 99, "inspect", {}))["verification"]
        assert abs(v["volume_mm3"] - 24000) <= 1e-6 * 24000 and abs(v["bbox_mm"]["max"]["z"] - 30) <= 1e-6, v
    finally:
        w.close()
    reload = "PATH = %r\n" % str(tmp_path / "planted.ckpt") + PLANTED.replace(
        "print(", "a.save_checkpoint('p', PATH); a = FreeCADAdapter(); a.load_checkpoint('p', PATH); print(")
    out = subprocess.run([freecad_python(), "-c", reload], cwd=Path(__file__).parent, capture_output=True, text=True, timeout=120)
    assert out.returncode == 0, out.stderr
    nodes = {n["name"]: n for n in json.loads(out.stdout.strip().splitlines()[-1])}
    assert (nodes["p-1"]["dof"], nodes["p-3"]["dof"]) == (0, 4), nodes


def test_each_feature_reports_freecads_own_command_read_back_from_the_document():
    """Council C3: the record's actual CAD command is FreeCAD's own object and the properties it holds after the recompute,
    so the edges a fillet used (FreeCAD's EdgeN, the answer to a <feature>:edge:<n> name) are kept."""
    steps = plate("n") + [("fillet", {"edges": ["n-2:edge:0", "n-2:edge:3"], "radius": mm(2)}),
                          ("hole", {"diameter": mm(3), "through_all": True, "positions": [{"x": mm(5), "y": mm(0)}]})]
    w = WorkerProxy(freecad_python())
    try:
        assert w.run(op("n", 0, "new_part", {"name": "n"}))["status"] == "succeeded"
        sketch, pad, fillet, hole = [w.run(op("n", i + 1, kind, p))["result"]["native"] for i, (kind, p) in enumerate(steps)]
    finally:
        w.close()
    assert sketch["type"] == "Sketcher::SketchObject" and sketch["ConstraintCount"] == 12, sketch
    assert pad == {"type": "PartDesign::Pad", "name": "Pad", "Profile": [sketch["name"], []], "Length": 10.0, "Midplane": False, "Reversed": False}, pad
    assert fillet["type"] == "PartDesign::Fillet" and fillet["Radius"] == 2.0 and fillet["Base"][0] == "Pad", fillet
    assert len(fillet["Base"][1]) == 2 and all(re.fullmatch(r"Edge\d+", e) for e in fillet["Base"][1]), fillet
    assert (hole["type"], hole["Diameter"], hole["DrillPoint"], hole["DepthType"]) == ("PartDesign::Hole", 3.0, "Flat", "ThroughAll"), hole


def test_a_failed_load_answers_and_keeps_every_other_document(tmp_path):
    """Council C4: a checkpoint FreeCAD cannot open is answered as a failed load; the worker keeps running, and every other
    document it holds."""
    junk = tmp_path / "junk.ckpt"
    junk.write_bytes(b"not a FreeCAD file")
    w = WorkerProxy(freecad_python())
    try:
        kept = run_steps(w, "b", plate("b"))
        assert w.run(op("a", 0, "new_part", {"name": "a"}))["status"] == "succeeded"
        out = w.load("a", str(junk))
        assert out["kind"] == "loaded" and out["status"] == "failed" and out["error"]["code"] == "kernel_error", out
        assert w.run(op("b", 99, "inspect", {}))["verification"] == kept
    finally:
        w.close()


def test_the_tree_names_each_node_by_its_operation_even_when_freecad_uses_that_name():
    """Council C10: FreeCAD makes labels unique, so an operation id equal to one of its own names ("Body") would come back
    renamed; the tree names each node by the operation that made it."""
    ops = [op("t", 0, "new_part", {"name": "t"}),
           {**op("t", 1, "sketch_rectangle", {"plane": "top", "width": mm(10), "height": mm(10)}), "id": "Body"},
           {**op("t", 2, "extrude", {"sketch": "Body", "depth": mm(2)}), "id": "e"}]
    w = WorkerProxy(freecad_python())
    try:
        assert [w.run(o)["status"] for o in ops] == ["succeeded"] * 3
        tree = w.tree("t")["tree"]
    finally:
        w.close()
    assert [(n["name"], n["depends_on"]) for n in tree] == [("Body", []), ("e", ["Body"])], tree


MATCHES = """
from adapter_freecad import _matches
part = {"valid": True, "volume_mm3": 100.0, "bbox_mm": {"min": {"x": 0, "y": 0, "z": 0}, "max": {"x": 10, "y": 10, "z": 1}},
        "counts": {"solids": 1, "faces": 6, "edges": 12}}
print(_matches(part, part), _matches({**part, "valid": False}, part), _matches({**part, "counts": {**part["counts"], "solids": 2}}, part))
"""


def test_an_export_counts_only_when_its_reimport_is_one_valid_solid():
    """Council C11: a re-import with the part's volume and box that is not a valid solid, or is two solids, does not match."""
    out = subprocess.run([freecad_python(), "-c", MATCHES], cwd=Path(__file__).parent, capture_output=True, text=True, timeout=120)
    assert out.returncode == 0, out.stderr
    assert out.stdout.split()[-3:] == ["True", "False", "False"], out.stdout


def test_an_assembly_measures_the_interference_the_kernel_measures_and_keeps_its_copies(tmp_path):
    """Two 10 mm cubes, the second moved 5 mm along x: 500 mm3 in common, by hand, on FreeCAD and on the kernel. A component is
    the part as it was when added, so changing the part afterwards leaves the assembly as built; an assembly takes no part
    operation and no assembly as a component; and a reopened checkpoint measures the same (L15 T2)."""
    cube = [("sketch_rectangle", {"plane": "top", "width": mm(10), "height": mm(10)}), ("extrude", {"depth": mm(10)})]
    at = lambda x: {"x": mm(x), "y": mm(0), "z": mm(0)}
    w = WorkerProxy(freecad_python(), str(tmp_path))
    try:
        for a in (w, KernelAdapter(artifact_dir=str(tmp_path))):
            build(a, "cube", cube)
            outs = [a.run(op("asm", 0, "new_assembly", {"name": "pair"})),
                    a.run(op("asm", 1, "add_component", {"name": "left", "part": "cube", "position": at(0)})),
                    a.run(op("asm", 2, "add_component", {"name": "right", "part": "cube", "position": at(5)}))]
            assert [o["status"] for o in outs] == ["succeeded"] * 3, outs
            assert outs[2]["result"]["components"] == 2 and outs[2]["verification"]["counts"]["solids"] == 2, outs[2]
            got = a.run(op("asm", 3, "check_interference", {}))
            assert got["status"] == "succeeded" and [p["a"] + "/" + p["b"] for p in got["result"]["pairs"]] == ["left/right"], got
            assert abs(got["result"]["volume_mm3"] - 500) < 1e-6, got
            assert abs(got["verification"]["volume_mm3"] - 2000) < 1e-6, got  # each component whole, overlap counted twice
            assert a.run(op("cube", 5, "modify_dimension", {"parameter": "cube-2.depth", "value": mm(20)}))["status"] == "succeeded"
            assert abs(a.run(op("asm", 4, "check_interference", {}))["result"]["volume_mm3"] - 500) < 1e-6
            refused = [a.run(op("asm", 5, "sketch_circle", {"plane": "top", "diameter": mm(4)})),
                       a.run(op("asm", 6, "add_component", {"name": "left", "part": "cube", "position": at(20)})),
                       a.run(op("asm", 7, "add_component", {"name": "nested", "part": "asm", "position": at(0)})),
                       a.run(op("cube", 6, "add_component", {"name": "x", "part": "cube", "position": at(0)})),
                       a.run(op("cube", 7, "check_interference", {}))]
            assert [(o["error"] or {}).get("code") for o in refused] == ["precondition_failed"] * 5, refused
        path = str(tmp_path / "asm.FCStd")
        w.save("asm", path)
        w.load("asm", path)
        again = w.run(op("asm", 8, "check_interference", {}))
        assert again["status"] == "succeeded" and abs(again["result"]["volume_mm3"] - 500) < 1e-6, again
    finally:
        w.close()


def test_components_that_only_touch_have_no_interference_on_either_adapter(tmp_path):
    """A 20 mm rod through a ring with a 20 mm bore, their cylinders coincident: nothing in common, by hand 0 mm3, on FreeCAD and on
    the kernel, whose empty intersection of imported solids is no shape at all (found by the CADBench self-check, L15 T3)."""
    at = lambda z: {"x": mm(0), "y": mm(0), "z": mm(z)}
    w = WorkerProxy(freecad_python(), str(tmp_path))
    try:
        for a in (w, KernelAdapter(artifact_dir=str(tmp_path))):
            build(a, "rod", [("sketch_circle", {"plane": "top", "diameter": mm(20)}), ("extrude", {"depth": mm(100)})])
            build(a, "ring", [("sketch_circle", {"plane": "top", "diameter": mm(42)}), ("extrude", {"depth": mm(12)}),
                              ("hole", {"diameter": mm(20), "through_all": True, "positions": [{"x": mm(0), "y": mm(0)}]})])
            outs = [a.run(op("fit", 0, "new_assembly", {"name": "fit"})),
                    a.run(op("fit", 1, "add_component", {"name": "rod", "part": "rod", "position": at(0)})),
                    a.run(op("fit", 2, "add_component", {"name": "ring", "part": "ring", "position": at(10)})),
                    a.run(op("fit", 3, "check_interference", {}))]
            assert [o["status"] for o in outs] == ["succeeded"] * 4, outs
            assert abs(outs[3]["result"]["volume_mm3"]) < 0.01, outs[3]
            # the same two parts read back from STEP, as the CADBench grader measures them
            files = [a.run(op(d, 10, "export", {"format": "step"}))["result"]["path"] for d in ("rod", "ring")]
            outs = [a.run(op(d, 0, "import", {"artifact": f})) for d, f in zip(("rod2", "ring2"), files)]
            outs += [a.run(op("fit2", 0, "new_assembly", {"name": "fit2"})),
                     a.run(op("fit2", 1, "add_component", {"name": "rod", "part": "rod2", "position": at(0)})),
                     a.run(op("fit2", 2, "add_component", {"name": "ring", "part": "ring2", "position": at(10)})),
                     a.run(op("fit2", 3, "check_interference", {}))]
            assert [o["status"] for o in outs] == ["succeeded"] * 6, outs
            assert abs(outs[5]["result"]["volume_mm3"]) < 0.01, outs[5]
    finally:
        w.close()


def test_an_assembly_lists_its_placed_components_and_no_edges_and_freecad_reads_its_tree(tmp_path):
    """An assembly's inspection lists each component where it is placed, and no edges, since no operation takes an assembly's
    edges (the two adapters named them differently); FreeCAD's feature tree lists the components (L15 T4 C15, C16; the agent
    checks the placement a request states against this list, C2)."""
    at = lambda z: {"x": mm(0), "y": mm(0), "z": mm(z)}
    w = WorkerProxy(freecad_python(), str(tmp_path))
    try:
        for a in (w, KernelAdapter(artifact_dir=str(tmp_path))):
            build(a, "cube", [("sketch_rectangle", {"plane": "top", "width": mm(10), "height": mm(10)}), ("extrude", {"depth": mm(10)})])
            outs = [a.run(op("asm", 0, "new_assembly", {"name": "pair"})), a.run(op("asm", 1, "add_component", {"name": "low", "part": "cube", "position": at(0)})),
                    a.run(op("asm", 2, "add_component", {"name": "high", "part": "cube", "position": at(30)}))]
            assert [o["status"] for o in outs] == ["succeeded"] * 3, outs
            got = a.run(op("asm", 3, "inspect", {}))["result"]
            assert got["edges"] == [], got["edges"][:2]
            comps = {c["name"]: c for c in got["components"]}
            assert list(comps) == ["low", "high"], got["components"]
            assert [round(comps["high"]["bbox_mm"][e]["z"], 6) for e in ("min", "max")] == [30, 40], comps
            assert abs(comps["low"]["volume_mm3"] - 1000) < 1e-6, comps
            assert "components" not in a.run(op("cube", 9, "inspect", {}))["result"]
        tree = w.tree("asm")
        assert tree["status"] == "succeeded" and [n["name"] for n in tree["tree"]] == ["low", "high"], tree
    finally:
        w.close()


def test_an_imported_brep_keeps_the_placement_its_shape_carries(tmp_path):
    """A BREP of a shape moved 30 mm along x imports where the file puts it, on both adapters, as a STEP does (L15 T4 C19)."""
    from build123d import Box, Pos, export_brep
    src = tmp_path / "moved.brep"
    assert export_brep(Box(10, 10, 10).moved(Pos(35, 5, 5)), str(src))  # a 10 mm cube from x = 30 to 40, its location in the file
    w = WorkerProxy(freecad_python(), str(tmp_path))
    try:
        for a in (w, KernelAdapter(artifact_dir=str(tmp_path))):
            assert a.run(op("moved", 0, "import", {"artifact": str(src)}))["status"] == "succeeded"
            v = a.run(op("moved", 1, "inspect", {}))["verification"]
            assert round(v["bbox_mm"]["min"]["x"], 6) == 30 and round(v["bbox_mm"]["max"]["x"], 6) == 40, v
    finally:
        w.close()
