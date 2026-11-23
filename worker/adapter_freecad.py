"""L11: FreeCAD through its own bundled Python (the worker runs inside that interpreter).

A document is a FreeCAD document holding one PartDesign Body. Each operation runs in an undo transaction that is
aborted when FreeCAD marks any object invalid, so a failed operation leaves the document as it was; FreeCAD keeps the
last good shape of an invalid feature without raising (L11 T1), so the body's shape alone proves nothing.
"""
import FreeCAD as App
import Part

from adapter import Adapter, PreconditionFailed, outcome
from adapter_contract import TYPES

V = App.Vector
# The kernel adapter's planes (build123d): x direction and normal. A sketch is placed on these axes rather than on
# FreeCAD's origin planes, so both adapters build the same solid from the same operation.
PLANES = {"top": (V(1, 0, 0), V(0, 0, 1)), "front": (V(1, 0, 0), V(0, -1, 0)), "right": (V(0, 1, 0), V(1, 0, 0))}
SUPPORTED = {"new_part", "sketch_rectangle", "sketch_circle", "sketch_polyline", "extrude", "inspect"}


def cad_version():
    major, minor, patch = App.Version()[:3]
    return "FreeCAD %s.%s.%s" % (major, minor, patch)


def _mm(length):
    return length["value"]  # the executor converts every length to mm before the adapter sees it


def _placement(p):
    x, z = PLANES[p["plane"]]
    y = z.cross(x)
    pl = App.Placement(App.Matrix(x.x, y.x, z.x, 0, x.y, y.y, z.y, 0, x.z, y.z, z.z, 0, 0, 0, 0, 1))
    pl.Base = z * (_mm(p["offset"]) if "offset" in p else 0)
    return pl


def _geometry(kind, p):
    if kind == "sketch_polyline":
        pts = [V(_mm(q["x"]), _mm(q["y"]), 0) for q in p["points"]]
    else:
        c = V(_mm(p["center"]["x"]), _mm(p["center"]["y"]), 0) if "center" in p else V(0, 0, 0)
        if kind == "sketch_circle":
            return [Part.Circle(c, V(0, 0, 1), _mm(p["diameter"]) / 2)]
        w, h = _mm(p["width"]) / 2, _mm(p["height"]) / 2
        pts = [c + V(-w, -h, 0), c + V(w, -h, 0), c + V(w, h, 0), c + V(-w, h, 0)]
    return [Part.LineSegment(a, b) for a, b in zip(pts, pts[1:] + pts[:1])]


def _xyz(x, y, z):
    return {"x": x, "y": y, "z": z}


def _verification(shape):
    if shape is None:
        return {"valid": False, "volume_mm3": 0, "bbox_mm": {"min": _xyz(0, 0, 0), "max": _xyz(0, 0, 0)},
                "counts": {"solids": 0, "faces": 0, "edges": 0}}
    bb = shape.BoundBox
    return {"valid": shape.isValid(), "volume_mm3": shape.Volume,
            "bbox_mm": {"min": _xyz(bb.XMin, bb.YMin, bb.ZMin), "max": _xyz(bb.XMax, bb.YMax, bb.ZMax)},
            "counts": {"solids": len(shape.Solids), "faces": len(shape.Faces), "edges": len(shape.Edges)}}


class FreeCADAdapter(Adapter):
    def __init__(self):
        self.docs = {}  # document id -> {"doc": FreeCAD document, "body": its Body, "objects": {operation id: object}}

    def capabilities(self):
        return {"adapter": "freecad", "version": "1", "cad_version": cad_version(), "documents": ["part"], "exports": [],
                "operations": {t: "supported" if t in SUPPORTED else "unsupported" for t in TYPES}}

    def health(self):
        return {"ok": True, "cad_version": cad_version()}

    def _doc(self, op):
        d = self.docs.get(op["target"]["document"])
        if d is None:
            raise PreconditionFailed("document %s does not exist" % op["target"]["document"])
        return d

    def _change(self, op, make):
        d = self._doc(op)
        doc = d["doc"]
        doc.openTransaction(op["id"])
        try:
            obj = make(d)
            doc.recompute()
            bad = [o.Label for o in doc.Objects if "Invalid" in o.State]
            if bad:
                raise RuntimeError("FreeCAD marked %s invalid" % ", ".join(bad))
        except Exception:
            doc.abortTransaction()
            doc.recompute()
            raise
        doc.commitTransaction()
        d["objects"][op["id"]] = obj
        return outcome("succeeded", result={"id": op["id"]})

    def create_part(self, op):
        name = op["target"]["document"]
        if name in self.docs:
            raise PreconditionFailed("document %s already exists" % name)
        doc = App.newDocument()
        doc.UndoMode = 1
        body = doc.addObject("PartDesign::Body", "Body")
        # FreeCAD 1.1 lets a body hold several solids; with this off, FreeCAD itself marks a feature invalid when it
        # leaves a second solid or none (a self-intersecting profile), instead of reporting it built (L11 T2).
        body.AllowCompound = False
        doc.recompute()
        self.docs[name] = {"doc": doc, "body": body, "objects": {op["id"]: body}}
        return outcome("succeeded", result={"id": op["id"]})

    def create_sketch(self, op):
        def make(d):
            s = d["body"].newObject("Sketcher::SketchObject", "Sketch")
            s.Label, s.MapMode, s.Placement = op["id"], "Deactivated", _placement(op["params"])
            for g in _geometry(op["type"], op["params"]):
                s.addGeometry(g, False)
            return s
        return self._change(op, make)

    def create_feature(self, op):  # extrude only: the manifest leaves the other features unsupported
        p = op["params"]

        def make(d):
            sketch = d["objects"].get(p["sketch"])
            if sketch is None or sketch.TypeId != "Sketcher::SketchObject":
                raise PreconditionFailed("sketch %s does not exist" % p["sketch"])
            pad = d["body"].newObject("PartDesign::Pad", "Pad")
            pad.Label, pad.Profile, pad.Length = op["id"], sketch, _mm(p["depth"])
            pad.Midplane = p.get("direction") == "mid_plane"
            pad.Reversed = p.get("direction") == "reverse"
            return pad
        return self._change(op, make)

    def inspect_geometry(self, op):
        d = self.docs.get(op["target"]["document"])
        shape = d["body"].Shape if d else None
        if shape is not None and (shape.isNull() or not shape.Solids):
            shape = None
        result = {"features": list(d["objects"]) if d else [], "material": None, "area_mm2": shape.Area if shape else 0,
                  "cylindrical_faces": sum(f.Surface.TypeId == "Part::GeomCylinder" for f in shape.Faces) if shape else 0}
        return outcome("succeeded", result=result, verification=_verification(shape))
