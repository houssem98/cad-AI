"""L11: FreeCAD through its own bundled Python (the worker runs inside that interpreter).

A document is a FreeCAD document holding one PartDesign Body. Each operation runs in an undo transaction that is
aborted when FreeCAD marks any object invalid, so a failed operation leaves the document as it was; FreeCAD keeps the
last good shape of an invalid feature without raising (L11 T1), so the body's shape alone proves nothing.
"""
import FreeCAD as App
import Part

from adapter import Adapter, PreconditionFailed, VerificationFailed, outcome
from adapter_contract import TYPES

V = App.Vector
# The kernel adapter's planes (build123d): x direction and normal. A sketch is placed on these axes rather than on
# FreeCAD's origin planes, so both adapters build the same solid from the same operation.
PLANES = {"top": (V(1, 0, 0), V(0, 0, 1)), "front": (V(1, 0, 0), V(0, -1, 0)), "right": (V(0, 1, 0), V(1, 0, 0))}
SUPPORTED = {"new_part", "sketch_rectangle", "sketch_circle", "sketch_polyline", "extrude", "cut", "hole", "inspect"}
REMOVED_MIN_MM3 = 1e-6  # as the kernel adapter: a cut or hole must remove material where it says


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

    def create_feature(self, op):  # extrude, cut and hole; the manifest leaves the other features unsupported
        return self._change(op, getattr(self, "_" + op["type"])(op))

    @staticmethod
    def _sketch(d, name):
        sketch = d["objects"].get(name)
        if sketch is None or sketch.TypeId != "Sketcher::SketchObject":
            raise PreconditionFailed("sketch %s does not exist" % name)
        return sketch

    @staticmethod
    def _solid(d, what):
        shape = d["body"].Shape
        if shape.isNull() or not shape.Solids:
            raise PreconditionFailed("%s needs a solid first" % what)
        return shape

    @staticmethod
    def _removes(shape, tool, what):
        """Checked before FreeCAD runs the feature, as the kernel adapter checks: the tool must overlap the solid."""
        if shape.common(tool).Volume <= REMOVED_MIN_MM3:
            raise VerificationFailed("%s removed no material" % what)

    def _extrude(self, op):
        p = op["params"]

        def make(d):
            pad = d["body"].newObject("PartDesign::Pad", "Pad")
            pad.Label, pad.Profile, pad.Length = op["id"], self._sketch(d, p["sketch"]), _mm(p["depth"])
            pad.Midplane = p.get("direction") == "mid_plane"
            pad.Reversed = p.get("direction") == "reverse"
            return pad
        return make

    def _cut(self, op):
        """A PartDesign Pocket. As in the kernel adapter, a depth cut goes along the sketch's normal; a through-all cut
        goes both ways."""
        p = op["params"]

        def make(d):
            sketch, shape = self._sketch(d, p["sketch"]), self._solid(d, "cut %s" % op["id"])
            face = Part.Face(sketch.Shape.Wires)
            normal = sketch.Placement.Rotation.multVec(V(0, 0, 1))
            if p.get("through_all"):
                span = shape.BoundBox.DiagonalLength + 1
                tool = face.translated(normal * -span).extrude(normal * 2 * span)
            else:
                tool = face.extrude(normal * _mm(p["depth"]))
            self._removes(shape, tool, "cut")
            pocket = d["body"].newObject("PartDesign::Pocket", "Pocket")
            pocket.Label, pocket.Profile = op["id"], sketch
            if p.get("through_all"):
                pocket.Type, pocket.Midplane = "ThroughAll", True
            else:
                pocket.Type, pocket.Length, pocket.Reversed = "Length", _mm(p["depth"]), True
            return pocket
        return make

    def _hole(self, op):
        """A PartDesign Hole drilled down from the solid's top face, flat bottomed, at each position, as the kernel adapter
        drills; its centres are a helper sketch on that face."""
        p = op["params"]
        if bool(p.get("through_all")) == ("depth" in p):
            raise PreconditionFailed("a hole needs exactly one of depth and through_all")

        def make(d):
            shape = self._solid(d, "hole %s" % op["id"])
            bb, r = shape.BoundBox, _mm(p["diameter"]) / 2
            for q in p["positions"]:
                x, y = _mm(q["x"]), _mm(q["y"])
                low, high = (bb.ZMin - 1, bb.ZMax + 1) if p.get("through_all") else (bb.ZMax - _mm(p["depth"]), bb.ZMax)
                self._removes(shape, Part.makeCylinder(r, high - low, V(x, y, low)), "hole at (%g, %g)" % (x, y))
            centres = d["body"].newObject("Sketcher::SketchObject", "HoleCentres")
            centres.Label, centres.MapMode = op["id"] + " centres", "Deactivated"
            centres.Placement = App.Placement(V(0, 0, bb.ZMax), App.Rotation())
            for q in p["positions"]:
                centres.addGeometry(Part.Circle(V(_mm(q["x"]), _mm(q["y"]), 0), V(0, 0, 1), r), False)
            hole = d["body"].newObject("PartDesign::Hole", "Hole")
            hole.Label, hole.Profile, hole.Diameter, hole.DrillPoint = op["id"], centres, 2 * r, "Flat"
            if p.get("through_all"):
                hole.DepthType = "ThroughAll"
            else:
                hole.DepthType, hole.Depth = "Dimension", _mm(p["depth"])
            return hole
        return make

    def inspect_geometry(self, op):
        d = self.docs.get(op["target"]["document"])
        shape = d["body"].Shape if d else None
        if shape is not None and (shape.isNull() or not shape.Solids):
            shape = None
        result = {"features": list(d["objects"]) if d else [], "material": None, "area_mm2": shape.Area if shape else 0,
                  "cylindrical_faces": sum(f.Surface.TypeId == "Part::GeomCylinder" for f in shape.Faces) if shape else 0}
        return outcome("succeeded", result=result, verification=_verification(shape))
