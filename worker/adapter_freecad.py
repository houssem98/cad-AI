"""L11: FreeCAD through its own bundled Python (the worker runs inside that interpreter).

A document is a FreeCAD document holding one PartDesign Body. Each operation runs in an undo transaction that is
aborted when FreeCAD marks any object invalid, so a failed operation leaves the document as it was; FreeCAD keeps the
last good shape of an invalid feature without raising (L11 T1), so the body's shape alone proves nothing.
"""
import base64
import hashlib
import json
import math
import os
import re
import tempfile
import uuid
from pathlib import Path

import FreeCAD as App
import Import
import Materials
import Part
import Sketcher

from adapter import Adapter, PreconditionFailed, VerificationFailed, outcome
from adapter_contract import TYPES

V = App.Vector
# The kernel adapter's planes (build123d): x direction and normal. A sketch is placed on these axes rather than on
# FreeCAD's origin planes, so both adapters build the same solid from the same operation.
PLANES = {"top": (V(1, 0, 0), V(0, 0, 1)), "front": (V(1, 0, 0), V(0, -1, 0)), "right": (V(0, 1, 0), V(1, 0, 0))}
SUPPORTED = set(TYPES)  # since L11 T5
SOLIDS = {"extrude": "Pad", "cut": "Pocket", "hole": "Hole", "fillet": "Fillet", "chamfer": "Chamfer"}  # operation: PartDesign feature
NAMED = {*SOLIDS, "import"}  # operations whose solid names edges, as the kernel adapter's snapshots do
ASSEMBLY_OPS = {"new_assembly", "add_component", "check_interference"}  # what an assembly document takes (L15 T2)
WRITERS = {"step": "exportStep", "brep": "exportBrep", "fcstd": None}  # fcstd: the document itself, saved natively (L11 T6)
REMOVED_MIN_MM3 = 1e-6  # as the kernel adapter: a cut or hole must remove material where it says
VOLUME_TOL, BBOX_TOL_MM = 1e-4, 1e-3  # as the kernel adapter: an export counts only when its re-import matches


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
        # a point repeating the one before it, or a last point closing onto the first, adds no side (council C9)
        pts = [q for i, q in enumerate(pts) if i == 0 or (q - pts[i - 1]).Length > 1e-7]
        if len(pts) > 1 and (pts[-1] - pts[0]).Length <= 1e-7:
            pts.pop()
    else:
        c = V(_mm(p["center"]["x"]), _mm(p["center"]["y"]), 0) if "center" in p else V(0, 0, 0)
        if kind == "sketch_circle":
            return [Part.Circle(c, V(0, 0, 1), _mm(p["diameter"]) / 2)]
        w, h = _mm(p["width"]) / 2, _mm(p["height"]) / 2
        pts = [c + V(-w, -h, 0), c + V(w, -h, 0), c + V(w, h, 0), c + V(-w, h, 0)]
    return [Part.LineSegment(a, b) for a, b in zip(pts, pts[1:] + pts[:1])]


def _constraints(geometry, kind=None, p=None):
    """Constraints that fix a sketch fully from the operation's own numbers, so FreeCAD's solver leaves it no freedom
    (L11 T8): circles by radius and centre; a rectangle by its closed corners, sides, width, height and first corner;
    a polyline by its closed corners and each corner's place."""
    C = Sketcher.Constraint
    if all(isinstance(g, Part.Circle) for g in geometry):
        return [c for i, g in enumerate(geometry)
                for c in (C("Radius", i, g.Radius), C("DistanceX", -1, 1, i, 3, g.Center.x), C("DistanceY", -1, 1, i, 3, g.Center.y))]
    n = len(geometry)
    out = [C("Coincident", i, 2, (i + 1) % n, 1) for i in range(n)]
    if kind == "sketch_rectangle":
        a = geometry[0].StartPoint
        return out + [C("Horizontal", 0), C("Horizontal", 2), C("Vertical", 1), C("Vertical", 3),
                      C("DistanceX", 0, 1, 0, 2, _mm(p["width"])), C("DistanceY", 1, 1, 1, 2, _mm(p["height"])),
                      C("DistanceX", -1, 1, 0, 1, a.x), C("DistanceY", -1, 1, 0, 1, a.y)]
    return out + [c for i, g in enumerate(geometry)
                  for c in (C("DistanceX", -1, 1, i, 1, g.StartPoint.x), C("DistanceY", -1, 1, i, 1, g.StartPoint.y))]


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


def _measure(shape):
    """The kernel adapter's _measure read from FreeCAD's shape, by the same rules (L12 T2): the drawing check and the
    text-to-CAD eval grade these. A hole is a concave cylinder closing a full turn over one stretch of its axis; rounds are
    convex part-turn cylinders; bevels are the widths of planar faces on no axis plane."""
    groups, rounds, bevels = {}, [], []
    for f in shape.Faces:
        u0, u1, v0, v1 = f.ParameterRange
        um, vm = (u0 + u1) / 2, (v0 + v1) / 2
        if isinstance(f.Surface, Part.Plane):
            n = f.normalAt(um, vm)
            if max(abs(n.x), abs(n.y), abs(n.z)) < 1 - 1e-6:
                bevels.append(round(f.Area / max(e.Length for e in f.Edges), 3))
            continue
        if not isinstance(f.Surface, Part.Cylinder):
            continue
        o, d, r = f.Surface.Center, f.Surface.Axis, f.Surface.Radius
        p = f.valueAt(um, vm)
        if f.normalAt(um, vm).dot(p - o - d * (p - o).dot(d)) >= 0:
            if u1 - u0 < 2 * math.pi - 1e-6:
                rounds.append(round(r, 3))
            continue
        if max((d.x, d.y, d.z), key=abs) < 0:
            d = App.Vector(-d.x, -d.y, -d.z)
        foot = o - d * o.dot(d)
        key = tuple(round(c, 4) for c in (foot.x, foot.y, foot.z, d.x, d.y, d.z, r))
        ts = [(v.Point - foot).dot(d) for v in f.Vertexes]
        groups.setdefault(key, []).append([min(ts), max(ts), u1 - u0])
    holes = []
    for key, stretches in groups.items():
        merged = []
        for lo, hi, turn in sorted(stretches):
            if merged and lo <= merged[-1][1] + 1e-6:
                merged[-1][1], merged[-1][2] = max(merged[-1][1], hi), merged[-1][2] + turn
            else:
                merged.append([lo, hi, turn])
        holes += [{"diameter": round(2 * key[6], 3), "depth": round(hi - lo, 3), "point": list(key[:3]), "direction": list(key[3:6])}
                  for lo, hi, turn in merged if turn > 2 * math.pi - 1e-6]
    return {"holes": len(holes), "hole_list": holes, "rounds": sorted(rounds), "bevels": sorted(bevels)}


def _matches(a, b):
    if not a["valid"] or a["counts"]["solids"] != b["counts"]["solids"]:  # council C11
        return False
    if abs(a["volume_mm3"] - b["volume_mm3"]) > VOLUME_TOL * abs(b["volume_mm3"]):
        return False
    return all(abs(a["bbox_mm"][end][axis] - b["bbox_mm"][end][axis]) <= BBOX_TOL_MM for end in ("min", "max") for axis in "xyz")


def _read(path):
    """A STEP or BREP file as a shape; a file that holds no solid is refused, as the kernel adapter refuses it."""
    shape = Part.Shape()
    shape.read(path)
    if shape.isNull() or not shape.Solids:
        raise ValueError("%s holds no solid" % Path(path).name)
    # A BREP keeps its shape's location outside the geometry, and a Body drops a base feature's placement; in a compound the
    # location stays with the shape (L15 T4 C19).
    return shape if shape.Placement.isIdentity() else Part.Compound([shape])


def _save(doc, path):
    """FreeCAD adds .FCStd to any other file name, so the copy is written under that name and moved to the one asked for."""
    tmp = path if path.endswith(".FCStd") else path + ".FCStd"
    doc.saveCopy(tmp)
    if tmp != path:
        os.replace(tmp, path)


def _rebuild(doc):
    """FreeCAD opens a file with every object up to date and its stored shape, so a plain recompute does nothing; touching
    each object makes it rebuild the model from its parameters and solve its sketches again (council C1, C8)."""
    for o in doc.Objects:
        o.touch()
    doc.recompute()


def _reopened(path):
    """A saved document opened on its own and rebuilt: its Body's shape, as FreeCAD recomputes it."""
    doc = App.openDocument(path)
    try:
        _rebuild(doc)
        body = next((o for o in doc.Objects if o.TypeId == "PartDesign::Body"), None)
        if body is None:  # an assembly: its components where they are placed (L15 T4 C9)
            return Part.makeCompound([o.Shape.copy() for o in doc.Objects if o.TypeId == "Part::Feature" and o.Name.startswith("Component")])
        return body.Shape.copy()
    finally:
        App.closeDocument(doc.Name)


# What FreeCAD holds for each kind of object the adapter makes, read back as the record's actual CAD command (council C3).
NATIVE = {"PartDesign::Body": ("AllowCompound",), "Sketcher::SketchObject": ("Placement", "ConstraintCount"),
          "PartDesign::Pad": ("Profile", "Length", "Midplane", "Reversed"), "PartDesign::Pocket": ("Profile", "Type", "Length", "Midplane", "Reversed"),
          "PartDesign::Hole": ("Profile", "Diameter", "DrillPoint", "DepthType", "Depth"), "PartDesign::Fillet": ("Base", "Radius"),
          "PartDesign::Chamfer": ("Base", "Size")}


def _value(v):
    if isinstance(v, (tuple, list)):
        return [_value(x) for x in v]  # a link with its sub-elements: (object, ["Edge8", ...])
    if isinstance(v, App.Placement):
        return {"base": list(v.Base), "rotation": list(v.Rotation.Q)}
    if hasattr(v, "TypeId") and hasattr(v, "Name"):
        return v.Name  # a document object
    return v.Value if hasattr(v, "Value") else v  # a Quantity, in mm


def _native(obj):
    return {"type": obj.TypeId, "name": obj.Name, **{p: _value(getattr(obj, p)) for p in NATIVE.get(obj.TypeId, ())}}


def _norm(name):
    return re.sub("[^a-z0-9]", "", name.lower().replace("aluminium", "aluminum"))


def _library_material(name):
    """FreeCAD's library material for a material name: the one it names, or else the only one it begins
    (aluminium_6061 is Aluminum-6061-T6); none when no name or several names fit."""
    want, mats = _norm(name), Materials.MaterialManager().Materials.values()
    exact = {m.Name: m for m in mats if _norm(m.Name) == want}
    starts = {m.Name: m for m in mats if _norm(m.Name).startswith(want)}
    return next(iter(exact.values())) if exact else next(iter(starts.values())) if len(starts) == 1 else None


# Edges are named as the kernel adapter names them, so one operation list means the same edges in both adapters.
def _edge_center(e):
    return e.valueAt(e.getParameterByLength(e.Length / 2))  # build123d's Edge.center(): halfway along the edge


def _edge_key(e):
    c = _edge_center(e)
    return (round(c.x, 6), round(c.y, 6), round(c.z, 6), round(e.Length, 6))


def _edge_type(e):
    return e.Curve.TypeId.split("::Geom")[-1].upper().replace("CURVE", "")  # Part::GeomLine -> LINE, as build123d names it


def _edge_list(shape, feature):
    out = []
    for i, e in enumerate(sorted(shape.Edges, key=_edge_key)):
        c = _edge_center(e)
        d = {"name": "%s:edge:%d" % (feature, i), "type": _edge_type(e), "center": [round(c.x, 3), round(c.y, 3), round(c.z, 3)],
             "length": round(e.Length, 3)}
        if d["type"] == "LINE":
            v = (e.valueAt(e.LastParameter) - e.valueAt(e.FirstParameter)).normalize()
            d["direction"] = [round(abs(v.x), 3) + 0, round(abs(v.y), 3) + 0, round(abs(v.z), 3) + 0]
        out.append(d)
    return out


# A drawing's views (L17 T2): the viewer's direction from the part and the sheet's x direction, as drawing.py's for the kernel.
VIEWS = {"front": ((0, -1, 0), (1, 0, 0)), "top": ((0, 0, 1), (1, 0, 0)), "right": ((1, 0, 0), (0, 1, 0)), "iso": ((1, -1, 1), (1, 1, 0))}
GAP = 25.0  # mm between views on a 1:1 sheet


def _items(get):
    """Every item a TechDraw view gives by index (getEdgeByIndex, getVertexByIndex), which raise past the last one."""
    out = []
    while True:
        try:
            out.append(get(len(out)))
        except ValueError:
            return out


def _ends(view, axis):
    """The view's two vertices furthest apart along the sheet's x or y, as TechDraw references."""
    vs = sorted(enumerate(_items(view.getVertexByIndex)), key=lambda iv: getattr(iv[1].Point, axis))
    return ["Vertex%d" % vs[0][0], "Vertex%d" % vs[-1][0]]


def _dxf_dimensions(path, centres):
    """TechDraw's DXF writer puts both points of a diameter dimension at the circle's centre, so a reader measures 0, and writes
    Ø as UTF-8 in a file that declares code page 1252 (L17 T1). Move the points to the circle's ends, write Ø as DXF's %%c, and
    return each dimension's text by its layer, which the writer names after the dimension."""
    t = Path(path).read_bytes().replace("⌀".encode(), b"%%c").decode("latin-1").split("\n")
    texts, i = {}, 0
    while i < len(t) - 1:
        if t[i].strip() != "0" or t[i + 1].strip() != "DIMENSION":
            i += 2
            continue
        j, at = i + 2, {}
        while t[j].strip() != "0":
            at.setdefault(t[j].strip(), j + 1)
            j += 2
        texts[t[at["8"]].strip()] = t[at["1"]].strip()
        if int(t[at["70"]]) & 7 == 3:
            x, y = float(t[at["10"]]), float(t[at["20"]])
            r = centres[(round(x, 3), round(y, 3))] / 2
            t[at["10"]], t[at["15"]] = "%.9f" % (x - r), "%.9f" % (x + r)
        i = j
    Path(path).write_bytes("\n".join(t).encode("latin-1"))
    return texts


class FreeCADAdapter(Adapter):
    def __init__(self, artifact_dir=None):
        # document id -> {"doc": FreeCAD document, "body": its Body, "objects": {operation id: object},
        # "ops": {operation id: operation}, "material": the name assigned, "default_material": the body's own}
        self.docs = {}
        self.artifact_dir = artifact_dir

    def capabilities(self):
        return {"adapter": "freecad", "version": "1", "cad_version": cad_version(), "documents": ["part", "assembly"], "exports": sorted(WRITERS),
                "operations": {t: "supported" if t in SUPPORTED else "unsupported" for t in TYPES}}

    def health(self):
        return {"ok": True, "cad_version": cad_version()}

    def _doc(self, op):
        d = self.docs.get(op["target"]["document"])
        if d is None:
            raise PreconditionFailed("document %s does not exist" % op["target"]["document"])
        if d["body"] is None and op["type"] not in ASSEMBLY_OPS | {"export"}:
            raise PreconditionFailed("document %s is an assembly; it takes components, not %s" % (op["target"]["document"], op["type"]))
        return d

    def _assembly(self, op):
        d = self._doc(op)
        if d["body"] is not None:
            raise PreconditionFailed("document %s is a part, not an assembly" % op["target"]["document"])
        return d

    @staticmethod
    def _components(d):
        """Each component's name and placed shape, in the order they were added."""
        return [(o["params"]["name"], d["objects"][k].Shape) for k, o in d["ops"].items() if o["type"] == "add_component"]

    def _shape(self, d):
        """A part's Body shape, or an assembly's components as one compound; None when there is no solid."""
        if d["body"] is not None:
            shape = d["body"].Shape
            return None if shape.isNull() or not shape.Solids else shape
        shapes = [sh for _, sh in self._components(d)]
        return Part.makeCompound(shapes) if shapes else None

    def create_assembly(self, op):
        """new_assembly makes a document holding FreeCAD's own Assembly object and its joint group. add_component places a
        copy of a part document's solid, as it is now, moved by the position, and grounds the first component as FreeCAD's
        assembly workbench does; a later change to the part leaves the assembly as built, as in the kernel adapter."""
        if op["type"] == "new_assembly":
            self._free(op)
            doc = App.newDocument()
            doc.UndoMode = 1
            asm = doc.addObject("Assembly::AssemblyObject", "Assembly")
            asm.newObject("Assembly::JointGroup", "Joints")
            doc.recompute()
            self.docs[op["target"]["document"]] = {"doc": doc, "body": None, "objects": {op["id"]: asm}, "ops": {op["id"]: op},
                                                   "material": None, "default_material": None}
            return outcome("succeeded", result={"id": op["id"], "native": _native(asm)})
        d, p = self._assembly(op), op["params"]
        source = self.docs.get(p["part"])
        if source is None:
            raise PreconditionFailed("part document %s does not exist" % p["part"])
        if source["body"] is None:
            raise PreconditionFailed("component %s must be a part document, not an assembly" % p["part"])
        shape = self._shape(source)
        if shape is None:
            raise PreconditionFailed("part document %s has no solid" % p["part"])
        if any(name == p["name"] for name, _ in self._components(d)):
            raise PreconditionFailed("component %s already exists" % p["name"])
        asm, first = d["objects"][next(iter(d["ops"]))], not self._components(d)

        def make():
            o = asm.newObject("Part::Feature", "Component")
            o.Label, o.Shape = p["name"], shape.copy()
            o.Placement = App.Placement(V(*(p["position"][k]["value"] for k in "xyz")), App.Rotation())
            if first:
                import JointObject  # FreeCAD's assembly workbench, headless since L15 T1
                ground = asm.Group[0].newObject("App::FeaturePython", "GroundedJoint")
                JointObject.GroundedJoint(ground, o)
            return o
        d["objects"][op["id"]] = self._change(d, op["id"], make)
        d["ops"][op["id"]] = op
        whole = self._shape(d)
        return outcome("succeeded", result={"id": op["id"], "components": len(whole.Solids), "native": _native(d["objects"][op["id"]])},
                       verification=_verification(whole))

    def check_interference(self, op):
        """The common volume of every pair of components, measured by FreeCAD; a read, like inspect."""
        d = self._assembly(op)
        comps = self._components(d)
        pairs = [{"a": a, "b": b, "volume_mm3": sa.common(sb).Volume} for i, (a, sa) in enumerate(comps) for b, sb in comps[i + 1:]]
        return outcome("succeeded", result={"id": op["id"], "pairs": pairs, "volume_mm3": sum(x["volume_mm3"] for x in pairs)},
                       verification=_verification(self._shape(d)))

    @staticmethod
    def _change(d, label, make):
        doc = d["doc"]
        doc.openTransaction(label)
        try:
            out = make()
            doc.recompute()
            # each with FreeCAD's own reason, which the record keeps as the failed feature's error (L12 T3)
            bad = ["%s invalid: %s" % (o.Label, o.getStatusString()) for o in doc.Objects if "Invalid" in o.State]
            if bad:
                raise RuntimeError("FreeCAD marked %s" % "; ".join(bad))
        except Exception:
            doc.abortTransaction()
            doc.recompute()
            raise
        doc.commitTransaction()
        return out

    def _free(self, op):
        if op["target"]["document"] in self.docs:
            raise PreconditionFailed("document %s already exists" % op["target"]["document"])

    @staticmethod
    def _new_doc():
        doc = App.newDocument()
        doc.UndoMode = 1
        body = doc.addObject("PartDesign::Body", "Body")
        # FreeCAD 1.1 lets a body hold several solids; with this off, FreeCAD itself marks a feature invalid when it
        # leaves a second solid or none (a self-intersecting profile), instead of reporting it built (L11 T2).
        body.AllowCompound = False
        doc.recompute()
        return {"doc": doc, "body": body, "objects": {}, "ops": {}, "material": None, "default_material": body.ShapeMaterial}

    def create_part(self, op):
        self._free(op)
        d = self._new_doc()
        d["objects"][op["id"]] = d["body"]
        self.docs[op["target"]["document"]] = d
        return outcome("succeeded", result={"id": op["id"], "native": _native(d["body"])})

    def import_document(self, op):
        """The file's solid becomes the base of a new document's Body, so features build on it; it names edges as a
        feature does. A file with no solid makes no document."""
        self._free(op)
        shape = _read(op["params"]["artifact"])
        d = self._new_doc()

        def make():
            base = d["doc"].addObject("Part::Feature", "Imported")
            base.Label, base.Shape = op["id"], shape
            d["body"].BaseFeature = base
            return base
        try:
            d["objects"][op["id"]] = self._change(d, op["id"], make)
        except Exception:
            App.closeDocument(d["doc"].Name)
            raise
        d["ops"][op["id"]] = op
        self.docs[op["target"]["document"]] = d
        return outcome("succeeded", result={"id": op["id"], "native": _native(d["objects"][op["id"]])})

    def apply_material(self, op):
        """The name is recorded as given, as the kernel adapter records it, and set on the Body natively when FreeCAD's
        library holds that material; the result says which, read back from the Body."""
        d, name = self._doc(op), op["params"]["material"]
        m = _library_material(name)

        def make():
            d["body"].ShapeMaterial = m or d["default_material"]
        self._change(d, op["id"], make)
        d["objects"][op["id"]], d["material"] = d["body"], name
        return outcome("succeeded", result={"id": op["id"], "freecad_material": d["body"].ShapeMaterial.Name if m else None})

    def export_document(self, op):
        d = self._doc(op)
        name = op["params"].get("component")
        shape = self._shape(d) if name is None else dict(self._components(d)).get(name) if d["body"] is None else None
        if name is not None and shape is None:  # one component of an assembly, where it is placed (L15 T3)
            raise PreconditionFailed("document %s has no component %s" % (op["target"]["document"], name))
        if shape is None:
            raise PreconditionFailed("the document has no solid to export")
        if not self.artifact_dir:
            raise RuntimeError("the worker was started without an artifact folder")
        fmt = op["params"]["format"]
        path = Path(self.artifact_dir) / ("%s.%s" % (uuid.uuid4().hex, fmt))
        if fmt == "fcstd":
            self._write(d, str(path))
        else:
            getattr(shape, WRITERS[fmt])(str(path))
        if not path.is_file():
            raise RuntimeError("FreeCAD did not write %s" % path.name)
        data = path.read_bytes()
        result = {"artifact": op["id"], "path": str(path), "format": fmt, "sha256": hashlib.sha256(data).hexdigest(), "bytes": len(data)}
        back = _verification(_reopened(str(path)) if fmt == "fcstd" else _read(str(path)))
        if not _matches(back, _verification(shape)):
            return outcome("failed", result=result, verification=back,
                           error={"code": "verification_failed", "message": "the re-imported %s differs from the part" % fmt})
        return outcome("succeeded", result=result, verification=back)

    def _add(self, op):
        d, kind = self._doc(op), op["type"]

        def make():
            if kind.startswith("sketch_"):
                obj = d["body"].newObject("Sketcher::SketchObject", "Sketch")
            else:
                if kind == "hole":
                    centres = d["body"].newObject("Sketcher::SketchObject", "HoleCentres")
                    centres.Label, centres.MapMode = op["id"] + " centres", "Deactivated"
                obj = d["body"].newObject("PartDesign::" + SOLIDS[kind], SOLIDS[kind])
                if kind == "hole":
                    obj.Profile = centres
            obj.Label = op["id"]
            self._configure(d, obj, op)
            return obj
        d["objects"][op["id"]] = self._change(d, op["id"], make)
        d["ops"][op["id"]] = op
        return outcome("succeeded", result={"id": op["id"], "native": _native(d["objects"][op["id"]])})

    create_sketch = create_feature = _add

    def modify_feature(self, op):
        """The changed length is set on its native feature or sketch, then that operation and every later one is set
        again in order, each from the solid before it, so edges are found anew and every check runs again, as the kernel
        adapter replays its history; FreeCAD's recompute alone leaves a stale feature behind (L11 T1)."""
        d = self._doc(op)
        feature, _, name = op["params"]["parameter"].partition(".")
        old = d["ops"].get(feature)
        if old is None or not (isinstance(old["params"].get(name), dict) and "value" in old["params"][name]):
            raise PreconditionFailed("no length parameter %s" % op["params"]["parameter"])
        ops = {**d["ops"], feature: {**old, "params": {**old["params"], name: op["params"]["value"]}}}
        replayed = list(ops)[list(ops).index(feature):]

        def make():
            for oid in replayed:
                self._configure(d, d["objects"][oid], ops[oid])
                d["doc"].recompute()
        self._change(d, op["id"], make)
        d["ops"] = ops
        return outcome("succeeded", result={"id": op["id"], "native": [_native(d["objects"][oid]) for oid in replayed]})

    def _configure(self, d, obj, op):
        """Sets every property the operation gives, on a new object or, after a change, on an existing one."""
        kind, p = op["type"], op["params"]
        if kind.startswith("sketch_"):
            obj.MapMode, obj.Placement = "Deactivated", _placement(p)
            obj.deleteAllGeometry()
            geometry = _geometry(kind, p)
            for g in geometry:
                obj.addGeometry(g, False)
            obj.addConstraint(_constraints(geometry, kind, p))
            return
        base = obj.BaseFeature.Shape if obj.BaseFeature else None
        if kind != "extrude" and (base is None or base.isNull() or not base.Solids):
            raise PreconditionFailed("%s %s needs a solid first" % (kind, op["id"]))
        getattr(self, "_" + kind)(d, obj, p, base)

    @staticmethod
    def _sketch(d, name):
        sketch = d["objects"].get(name)
        if sketch is None or sketch.TypeId != "Sketcher::SketchObject":
            raise PreconditionFailed("sketch %s does not exist" % name)
        return sketch

    @staticmethod
    def _removes(shape, tool, what):
        """Checked before FreeCAD runs the feature: the tool must overlap the solid as cut so far, as the kernel adapter
        checks each removal in turn."""
        if shape.common(tool).Volume <= REMOVED_MIN_MM3:
            raise VerificationFailed("%s removed no material" % what)

    def _extrude(self, d, pad, p, _):
        pad.Profile, pad.Length = self._sketch(d, p["sketch"]), _mm(p["depth"])
        pad.Midplane, pad.Reversed = p.get("direction") == "mid_plane", p.get("direction") == "reverse"

    def _cut(self, d, pocket, p, base):
        """A PartDesign Pocket. As in the kernel adapter, a depth cut goes along the sketch's normal; a through-all cut
        goes both ways."""
        sketch = self._sketch(d, p["sketch"])
        face = Part.Face(sketch.Shape.Wires)
        normal = sketch.Placement.Rotation.multVec(V(0, 0, 1))
        if p.get("through_all"):
            span = base.BoundBox.DiagonalLength + 1
            tool = face.translated(normal * -span).extrude(normal * 2 * span)
        else:
            tool = face.extrude(normal * _mm(p["depth"]))
        self._removes(base, tool, "cut")
        pocket.Profile = sketch
        if p.get("through_all"):
            pocket.Type, pocket.Midplane = "ThroughAll", True
        else:
            pocket.Type, pocket.Length, pocket.Reversed = "Length", _mm(p["depth"]), True

    def _hole(self, d, hole, p, base):
        """A PartDesign Hole drilled down from the solid's top face, flat bottomed, at each position, as the kernel adapter
        drills; its centres are a helper sketch on that face, moved with it when a dimension changes."""
        if bool(p.get("through_all")) == ("depth" in p):
            raise PreconditionFailed("a hole needs exactly one of depth and through_all")
        bb, r, left = base.BoundBox, _mm(p["diameter"]) / 2, base
        for q in p["positions"]:
            x, y = _mm(q["x"]), _mm(q["y"])
            low, high = (bb.ZMin - 1, bb.ZMax + 1) if p.get("through_all") else (bb.ZMax - _mm(p["depth"]), bb.ZMax)
            tool = Part.makeCylinder(r, high - low, V(x, y, low))
            self._removes(left, tool, "hole at (%g, %g)" % (x, y))  # against the holes before it too (council C2)
            left = left.cut(tool)
        centres = hole.Profile[0]
        centres.Placement = App.Placement(V(0, 0, bb.ZMax), App.Rotation())
        centres.deleteAllGeometry()
        circles = [Part.Circle(V(_mm(q["x"]), _mm(q["y"]), 0), V(0, 0, 1), r) for q in p["positions"]]
        for c in circles:
            centres.addGeometry(c, False)
        centres.addConstraint(_constraints(circles))
        hole.Diameter, hole.DrillPoint = 2 * r, "Flat"
        if p.get("through_all"):
            hole.DepthType = "ThroughAll"
        else:
            hole.DepthType, hole.Depth = "Dimension", _mm(p["depth"])

    def _fillet(self, d, fillet, p, base):
        fillet.Base, fillet.Radius = (fillet.BaseFeature, self._edges(d, p["edges"], base)), _mm(p["radius"])

    def _chamfer(self, d, chamfer, p, base):
        chamfer.Base, chamfer.Size = (chamfer.BaseFeature, self._edges(d, p["edges"], base)), _mm(p["distance"])

    @staticmethod
    def _edges(d, names, base):
        """<feature id>:edge:<n> is the n-th edge of the solid right after that feature, found again in the solid the
        fillet or chamfer starts from as the edge of the same kind lying on it, as the kernel adapter finds it. FreeCAD's
        edge numbers are only the answer here, never the reference: they go stale when a dimension changes (L11 T1)."""
        found = []
        for name in names:
            feature, _, n = name.partition(":edge:")
            obj = d["objects"].get(feature)
            if feature not in d["ops"] or d["ops"][feature]["type"] not in NAMED or not n.isdigit() or int(n) >= len(obj.Shape.Edges):
                raise PreconditionFailed("unknown edge %s" % name)
            ref = sorted(obj.Shape.Edges, key=_edge_key)[int(n)]
            matches = [i for i, e in enumerate(base.Edges)
                       if _edge_type(e) == _edge_type(ref) and ref.distToShape(Part.Vertex(_edge_center(e)))[0] < 1e-4]
            if not matches:
                raise PreconditionFailed("edge %s no longer exists" % name)
            found.append("Edge%d" % (max(matches, key=lambda i: base.Edges[i].Length) + 1))
        return found

    @staticmethod
    def _write(d, path):
        """The document as a native FreeCAD file, carrying each object's operation so a reopened part can still change."""
        state = {"ops": list(d["ops"].values()), "objects": {k: o.Name for k, o in d["objects"].items()},
                 "material": d["material"], "default_material": d["default_material"].UUID if d["default_material"] else None}
        d["doc"].Meta = {**d["doc"].Meta, "cad_ai": json.dumps(state)}
        _save(d["doc"], path)

    def save_checkpoint(self, document, path):
        self._write(self.docs[document], path)

    def load_checkpoint(self, document, path):
        """Reopens and recomputes a checkpoint in place of the open document; no path drops the document."""
        old = self.docs.pop(document, None)
        if old is not None:
            App.closeDocument(old["doc"].Name)
        if path is None:
            return
        doc = App.openDocument(path)
        doc.UndoMode = 1
        _rebuild(doc)
        bad = [o.Label for o in doc.Objects if "Invalid" in o.State]
        if bad:
            raise RuntimeError("FreeCAD marked %s invalid on reopening" % ", ".join(bad))
        state = json.loads(doc.Meta["cad_ai"])
        self.docs[document] = {"doc": doc, "body": next((o for o in doc.Objects if o.TypeId == "PartDesign::Body"), None),  # None: an assembly
                               "objects": {k: doc.getObject(n) for k, n in state["objects"].items()},
                               "ops": {o["id"]: o for o in state["ops"]}, "material": state["material"],
                               "default_material": Materials.MaterialManager().getMaterial(state["default_material"]) if state["default_material"] else None}

    def inspect_feature_tree(self, document):
        """Each object the Body builds from, in order, with the objects it reads, from FreeCAD's own document (L11 T7)."""
        d = self.docs.get(document)
        if d is None:
            raise PreconditionFailed("document %s does not exist" % document)
        body = d["body"]
        if body is None:  # an assembly: its components, in the order they were added (L15 T4 C15)
            return {"tree": [{"name": o["params"]["name"], "type": d["objects"][k].TypeId, "depends_on": []}
                             for k, o in d["ops"].items() if o["type"] == "add_component"]}
        members = ([body.BaseFeature] if body.BaseFeature else []) + list(body.Group)
        inside = {o.Name for o in members}
        name = self._namer(d)
        sketch = lambda o: {"constraints": o.ConstraintCount, "dof": o.DoF} if o.TypeId == "Sketcher::SketchObject" else {}  # noqa: E731 (L11 T8)
        return {"tree": [{"name": name(o), "type": o.TypeId, "depends_on": sorted({name(x) for x in o.OutList if x.Name in inside}),
                          **sketch(o)} for o in members]}

    @staticmethod
    def _namer(d):
        """Each object named by the operation that made it, since FreeCAD renames a label it already uses (council C10)."""
        ids = {o.Name: k for k, o in d["objects"].items() if o.Name != d["body"].Name}
        ids.update({o.Profile[0].Name: k + " centres" for k, o in d["objects"].items() if o.TypeId == "PartDesign::Hole"})
        return lambda o: ids.get(o.Name, o.Label)

    def delete_feature(self, op):
        """A feature nothing builds on is removed. One that others build on is removed only to see what breaks: every node the
        feature tree (L11 T7) reaches from it is named, with those FreeCAD itself marks invalid, and the transaction is undone,
        so the document is as it was (L13 T4)."""
        d, feature = self._doc(op), op["params"]["feature"]
        obj = d["objects"].get(feature)
        if obj is None or obj is d["body"]:
            raise PreconditionFailed("no feature %s to delete" % feature)
        tree, broken = self.inspect_feature_tree(op["target"]["document"])["tree"], set()
        while more := {n["name"] for n in tree if n["name"] not in broken and ({feature} | broken) & set(n["depends_on"])}:
            broken |= more
        name, native = self._namer(d), _native(obj)  # the record names the object removed (council C10)

        # a hole goes with the sketch of its centres, which no operation names (council C4)
        gone = [obj] + (list(obj.Profile[0:1]) if obj.TypeId == "PartDesign::Hole" else [])

        def make():
            for o in gone:
                d["body"].removeObject(o)
                d["doc"].removeObject(o.Name)
            d["doc"].recompute()
            if broken:
                invalid = sorted(name(o) for o in d["doc"].Objects if "Invalid" in o.State)
                raise PreconditionFailed("deleting %s breaks %s" % (feature, ", ".join(sorted(broken))), {"broken": sorted(broken), "invalid": invalid})
        self._change(d, op["id"], make)
        del d["objects"][feature], d["ops"][feature]
        return outcome("succeeded", result={"id": op["id"], "deleted": feature, "native": native})

    def tessellate(self, document):
        """A GLB of the document's solid for the viewport, meshed and written by FreeCAD: a preview, never evidence (I3).
        A copy is meshed and written from a scratch document, so the part's own document and undo history stay as they were."""
        d = self.docs.get(document)
        shape = self._shape(d) if d else None
        if shape is None:
            raise PreconditionFailed("the document has no solid to preview")
        shape = shape.copy()
        shape.tessellate(0.1)  # FreeCAD's glTF writer writes only a mesh the shape already holds (L12 T7)
        scratch = App.newDocument()
        try:
            part = scratch.addObject("Part::Feature", "Preview")
            part.Shape = shape
            with tempfile.TemporaryDirectory() as folder:
                path = os.path.join(folder, "preview.glb")
                Import.export([part], path)
                data = Path(path).read_bytes()
        finally:
            App.closeDocument(scratch.Name)
        return {"glb": base64.b64encode(data).decode("ascii"), "bytes": len(data)}

    def draw_document(self, document, folder):
        """A TechDraw page of a copy of the document's solid in a scratch document, as tessellate's: three third-angle views and
        an isometric at 1:1, the size and each hole along Z dimensioned by TechDraw on the views, written by TechDraw's own DXF
        writer (L17 T1). Only DXF: SVG and PDF need FreeCAD's GUI. No hidden lines: the writer would draw them like visible
        ones on the view's layer. A hole with no circle in the top view is listed as not dimensioned."""
        import TechDraw
        d = self.docs.get(document)
        shape = self._shape(d) if d else None
        if shape is None:
            raise PreconditionFailed("the document has no solid to draw")
        bb = shape.BoundBox
        sx, sy, sz = bb.XLength, bb.YLength, bb.ZLength
        holes = [h for h in _measure(shape)["hole_list"] if h["direction"] == [0, 0, 1]]
        fx, fy = sx / 2 + GAP, sz / 2 + GAP
        at = {"front": (fx, fy), "top": (fx, fy + sz / 2 + GAP + sy / 2), "right": (fx + sx / 2 + GAP + sy / 2, fy),
              "iso": (fx + sx / 2 + 2 * GAP + sy + bb.DiagonalLength / 2, fy + sz / 2 + GAP + sy / 2)}
        scratch = App.newDocument()
        try:
            part = scratch.addObject("Part::Feature", "Part")
            part.Shape = shape.copy()
            page = scratch.addObject("TechDraw::DrawPage", "Page")
            page.Template = scratch.addObject("TechDraw::DrawSVGTemplate", "Template")
            page.Template.Template = os.path.join(App.getResourceDir(), "Mod", "TechDraw", "Templates", "ISO", "A3_Landscape_blank.svg")
            views = {}
            for name, (direction, across) in VIEWS.items():
                v = views[name] = scratch.addObject("TechDraw::DrawViewPart", name)
                page.addView(v)
                v.Source, v.Direction, v.XDirection = [part], App.Vector(*direction), App.Vector(*across)
                v.ScaleType, v.Scale, v.X, v.Y = "Custom", 1.0, *at[name]
            scratch.recompute()
            front, top = views["front"], views["top"]
            wanted = [("length", sx, "DistanceX", front, _ends(front, "x")), ("height", sz, "DistanceY", front, _ends(front, "y")),
                      ("width", sy, "DistanceY", top, _ends(top, "y"))]
            circles = [(i, e.Curve) for i, e in enumerate(_items(top.getEdgeByIndex)) if isinstance(e.Curve, Part.Circle)]
            centres, undimensioned = {}, []
            for n, h in enumerate(holes, 1):
                x, y = h["point"][0] - bb.Center.x, h["point"][1] - bb.Center.y
                i = next((i for i, c in circles if abs(c.Radius * 2 - h["diameter"]) < 1e-6 and abs(c.Center.x - x) < 1e-6 and abs(c.Center.y - y) < 1e-6), None)
                if i is None:
                    undimensioned.append(h)
                    continue
                wanted.append(("hole_%d" % n, h["diameter"], "Diameter", top, ["Edge%d" % i]))
                centres[(round(top.X.Value + x, 3), round(top.Y.Value + y, 3))] = h["diameter"]
            dims = []
            for name, value, kind, view, refs in wanted:
                dim = scratch.addObject("TechDraw::DrawViewDimension", name)
                dim.Type, dim.References2D = kind, [(view, r) for r in refs]
                page.addView(dim)
                dims.append((dim, value))
            scratch.recompute()
            for dim, value in dims:
                if abs(dim.getRawValue() - value) > 1e-6:
                    raise VerificationFailed("the drawing's %s reads %s mm, the model's is %s mm" % (dim.Name, dim.getRawValue(), value))
            Path(folder).mkdir(parents=True, exist_ok=True)
            path = str(Path(folder) / "drawing.dxf")
            TechDraw.writeDXFPage(page, path)
            texts = _dxf_dimensions(path, centres)
            report = [{"name": "hole" if dim.Name.startswith("hole") else dim.Name, "value": dim.getRawValue(),
                       "label": texts[dim.Name].replace("%%c", "Ø")} for dim, _ in dims]
        finally:
            App.closeDocument(scratch.Name)
        return {"views": list(VIEWS), "dimensions": report, "files": {"dxf": path}, "undimensioned_holes": undimensioned}

    def inspect_geometry(self, op):
        d = self.docs.get(op["target"]["document"])
        shape = self._shape(d) if d else None
        last = next((k for k in reversed(d["ops"]) if d["ops"][k]["type"] in NAMED), None) if d else None
        result = {"features": list(d["objects"]) if d else [], "material": d["material"] if d else None, "area_mm2": shape.Area if shape else 0,
                  "cylindrical_faces": sum(f.Surface.TypeId == "Part::GeomCylinder" for f in shape.Faces) if shape else 0,
                  "edges": _edge_list(shape, last) if shape and d["body"] is not None else [],
                  **(_measure(shape) if shape else {"holes": 0, "hole_list": [], "rounds": [], "bevels": []})}
        if d and d["body"] is None:  # each component where it is placed; no operation takes an assembly's edges (L15 T4 C2, C16)
            result["components"] = [{"name": n, "bbox_mm": _verification(sh)["bbox_mm"], "volume_mm3": sh.Volume} for n, sh in self._components(d)]
        return outcome("succeeded", result=result, verification=_verification(shape))
