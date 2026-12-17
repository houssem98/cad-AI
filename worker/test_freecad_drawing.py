"""L17 T2: a native TechDraw drawing from the FreeCAD adapter. Each dimension is read back from the exported DXF and checked
against the model as the kernel adapter builds it, a second witness that shares no code with FreeCAD."""
from collections import Counter

import ezdxf
import pytest
from ezdxf import bbox

from adapter_kernel import KernelAdapter
from test_freecad_adapter import WorkerProxy, freecad_python, mm, op

VIEWS = ["front", "top", "right", "iso"]
HOLES = [(30, 15), (30, 45), (55, 15), (55, 45), (80, 15), (80, 45)]


def bracket(doc):
    """CADBench's three-view-drawing part (evals/cadbench/tasks.json): a base, an upright and six through holes."""
    rect = lambda w, h, x, y: {"plane": "top", "width": mm(w), "height": mm(h), "center": {"x": mm(x), "y": mm(y)}}
    return [op(doc, 0, "new_part", {"name": doc}), op(doc, 1, "sketch_rectangle", rect(100, 60, 50, 30)),
            op(doc, 2, "extrude", {"sketch": doc + "-1", "depth": mm(8)}), op(doc, 3, "sketch_rectangle", rect(8, 60, 4, 30)),
            op(doc, 4, "extrude", {"sketch": doc + "-3", "depth": mm(70)}),
            op(doc, 5, "hole", {"diameter": mm(7), "through_all": True, "positions": [{"x": mm(x), "y": mm(y)} for x, y in HOLES]})]


@pytest.fixture(scope="module")
def model():
    """The labels the drawing must carry and each view's extent, from the kernel's inspection, not from either drawing."""
    k = KernelAdapter()
    for o in bracket("bracket"):
        assert k.run(o)["status"] == "succeeded", o["id"]
    got = k.run(op("bracket", 9, "inspect", {}))
    bb = got["verification"]["bbox_mm"]
    sx, sy, sz = (round(bb["max"][a] - bb["min"][a], 3) for a in "xyz")
    holes = ["Ø%g" % h["diameter"] for h in got["result"]["hole_list"] if h["direction"] == [0, 0, 1]]
    labels = Counter(["%g" % sx, "%g" % sy, "%g" % sz] + holes)
    assert labels == Counter(["100", "60", "70"] + ["Ø7"] * 6)
    return labels, {"front": (sx, sz), "top": (sx, sy), "right": (sy, sz)}


@pytest.fixture(scope="module")
def drawn(tmp_path_factory):
    tmp = tmp_path_factory.mktemp("freecad-drawing")
    w = WorkerProxy(freecad_python(), str(tmp))
    try:
        for o in bracket("bracket"):
            assert w.run(o)["status"] == "succeeded", o["id"]
        empty = w.run(op("empty", 0, "new_part", {"name": "empty"}))
        assert empty["status"] == "succeeded"
        return (w._ask({"kind": "draw", "document": "bracket", "folder": str(tmp / "drawing")}),
                w._ask({"kind": "draw", "document": "empty", "folder": str(tmp / "empty")}))
    finally:
        w.close()


def _on(p, e):
    if e.dxftype() == "LINE":
        a, b = e.dxf.start, e.dxf.end
        t = max(0.0, min(1.0, (p - a).dot(b - a) / (b - a).magnitude_square))
        return (a + (b - a) * t - p).magnitude < 1e-3
    if e.dxftype() in ("CIRCLE", "ARC"):
        return abs((p - e.dxf.center).magnitude - e.dxf.radius) < 1e-3
    return False


def test_the_report_names_the_views_and_carries_the_model_values(drawn, model):
    r = drawn[0]
    assert r["status"] == "succeeded", r
    assert r["views"] == VIEWS
    assert Counter(d["label"] for d in r["dimensions"]) == model[0]
    assert list(r["files"]) == ["dxf"], "SVG and PDF need FreeCAD's GUI (L17 T1); the report must not name them"


def test_every_dxf_dimension_measures_the_model_value_between_points_on_the_drawn_part(drawn, model):
    msp = ezdxf.readfile(drawn[0]["files"]["dxf"]).modelspace()
    dims = list(msp.query("DIMENSION"))
    labels = [d.dxf.text.replace("%%c", "Ø") for d in dims]
    assert Counter(labels) == model[0]
    geometry = [e for e in msp if e.dxf.layer in VIEWS]
    for d, label in zip(dims, labels):
        assert d.get_measurement() == pytest.approx(float(label.lstrip("Ø")), abs=1e-3), label
        ends = (d.dxf.defpoint, d.dxf.defpoint4) if label.startswith("Ø") else (d.dxf.defpoint2, d.dxf.defpoint3)
        for p in ends:
            assert any(_on(p, e) for e in geometry), "%s is not attached to the drawn part at %s" % (label, p)


def test_each_orthographic_view_is_on_its_own_layer_at_one_to_one_and_the_right_way_round(drawn, model):
    msp = ezdxf.readfile(drawn[0]["files"]["dxf"]).modelspace()
    for layer in VIEWS:
        assert len(msp.query('*[layer=="%s"]' % layer)) > 0, layer
    for layer, (w, h) in model[1].items():
        box = bbox.extents(msp.query('*[layer=="%s"]' % layer))
        assert (box.size.x, box.size.y) == (pytest.approx(w, abs=1e-3), pytest.approx(h, abs=1e-3)), layer
    circles = [(round(c.dxf.center.x, 3), round(c.dxf.center.y, 3), c.dxf.radius) for c in msp.query('CIRCLE[layer=="top"]')]
    assert Counter(r for *_, r in set(circles)) == Counter({3.5: 6}), circles


def test_a_document_with_no_solid_is_refused(drawn):
    r = drawn[1]
    assert (r["status"], r["error"]["code"]) == ("failed", "precondition_failed"), r
    assert r["error"]["message"] == "the document has no solid to draw"
