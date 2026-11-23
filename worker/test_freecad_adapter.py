"""L11 T1: the FreeCAD adapter, driven through the real worker running in FreeCAD's own Python."""
import json
import os
import subprocess
from pathlib import Path

from adapter import Adapter
from adapter_contract import check_adapter

WORKER = Path(__file__).parent / "main.py"


class WorkerProxy(Adapter):
    """An adapter that forwards each call to a worker process over its stdio protocol."""

    def __init__(self, python):
        self.proc = subprocess.Popen([python, str(WORKER), "--adapter", "freecad"], stdin=subprocess.PIPE,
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

    def close(self):
        self.proc.stdin.close()
        self.proc.wait(30)


def freecad_python():
    path = os.environ.get("FREECAD_PYTHON")
    assert path, "set FREECAD_PYTHON to FreeCAD's bundled python.exe (L11 T1); this test fails rather than skips"
    return path


CLAIMED = {"new_part", "sketch_rectangle", "sketch_circle", "sketch_polyline", "extrude", "inspect",  # since L11 T2
           "cut", "hole"}  # since L11 T3


def test_the_freecad_worker_reports_its_version_and_meets_the_contract_claiming_only_what_it_builds():
    w = WorkerProxy(freecad_python())
    try:
        h = w.health()
        assert h["ok"] and h["cad_version"].startswith("FreeCAD 1.1."), h
        m = w.capabilities()
        assert m["adapter"] == "freecad" and m["cad_version"] == h["cad_version"], m
        assert {t for t, c in m["operations"].items() if c == "supported"} == CLAIMED, m
        assert m["exports"] == [] and m["documents"] == ["part"], m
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


def run_steps(adapter, doc, steps):
    """new_part, then each step as <doc>-1, <doc>-2, ...; returns the inspection's verification."""
    outs = [adapter.run(op(doc, 0, "new_part", {"name": doc}))]
    outs += [adapter.run(op(doc, n + 1, kind, p)) for n, (kind, p) in enumerate(steps)]
    assert [o["status"] for o in outs] == ["succeeded"] * len(outs), outs
    return adapter.run(op(doc, 99, "inspect", {}))["verification"]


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
        after = w.run(op("p", 99, "inspect", {}))
        assert after["verification"] == before and not {"p-4", "p-5", "p-6"} & set(after["result"]["features"]), after
    finally:
        w.close()
