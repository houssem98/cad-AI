"""L16 T2: one linear static FEM solve of a STEP part, in FreeCAD's own Python, headless: Gmsh mesh, CalculiX solve, at each of
several mesh sizes. Run: <FreeCAD python> fem.py <input.json> <result.json> <working dir>.

The input names the part's faces by the side of its bounding box they lie on (x-min, ..., z-max). The result records every input
of the answer (units, material, constraints, loads, each mesh with its quality, the tool versions, whether each solve finished,
the assumptions) and beam theory's answer for the setup. A setup beam theory does not cover is refused before any solve: a
result nobody can check is not reported (docs/roadmap/FREECAD_ROADMAP.md, 4.3)."""
import glob
import hashlib
import json
import os
import re
import subprocess
import sys

BIN = os.path.dirname(sys.executable)
sys.path += [BIN, os.path.join(os.path.dirname(BIN), "lib")]

AXES = "xyz"
SIDES = [f"{a}-{e}" for a in AXES for e in ("min", "max")]
DIRECTIONS = [f"{s}{a}" for a in AXES for s in "+-"]
ASSUMPTIONS = [
    "linear elastic material, small displacements, static load",
    "one solid, so no contacts",
    "the force is spread evenly over the loaded faces; the fixed faces do not move at all",
    "second-order tetrahedra",
    "no safety factor is applied: the stresses are as computed",
]


class Unsolved(Exception):
    pass


class Refused(Exception):
    def __init__(self, code, message):
        super().__init__(message)
        self.code = code


def number(v, ok, what):
    if not isinstance(v, (int, float)) or isinstance(v, bool) or not ok(v):
        raise Refused("validation_failed", what)
    return float(v)


def read_input(spec):
    if not isinstance(spec, dict):
        raise Refused("validation_failed", "the input must be an object")
    step = spec.get("step")
    if not isinstance(step, str) or not os.path.isfile(step):
        raise Refused("validation_failed", f"no STEP file at {step}")
    m = spec.get("material")
    if not isinstance(m, dict) or not isinstance(m.get("name"), str) or not m["name"].strip():
        raise Refused("validation_failed", "material needs a name, E_MPa, nu and yield_MPa")
    number(m.get("E_MPa"), lambda v: v > 0, "material E_MPa must be a positive number (MPa)")
    number(m.get("yield_MPa"), lambda v: v > 0, "material yield_MPa must be a positive number (MPa)")
    number(m.get("nu"), lambda v: 0 <= v < 0.5, "material nu must be a number from 0 to below 0.5")
    f = spec.get("force")
    if spec.get("fixed") not in SIDES or not isinstance(f, dict) or f.get("side") not in SIDES:
        raise Refused("validation_failed", f"fixed and force.side must each be one of {', '.join(SIDES)}")
    if f["side"] == spec["fixed"]:
        raise Refused("validation_failed", "the force and the fixed support are on the same side")
    number(f.get("N"), lambda v: v > 0, "force N must be a positive number (newtons)")
    if f.get("direction") not in DIRECTIONS:
        raise Refused("validation_failed", f"force direction must be one of {', '.join(DIRECTIONS)}")
    sizes = spec.get("mesh_mm")
    if not isinstance(sizes, list) or len(sizes) < 3:
        raise Refused("validation_failed", "mesh_mm must list three or more element sizes (mm), coarsest first")
    for s in sizes:
        number(s, lambda v: v > 0, "each mesh size must be a positive number (mm)")
    if any(a < 1.3 * b for a, b in zip(sizes, sizes[1:])):
        raise Refused("validation_failed", "mesh_mm must go from coarsest to finest, each size at least 1.3 times finer than the last")
    return spec


def version(exe, args, pattern):
    out = subprocess.run([exe, *args], capture_output=True, text=True)
    found = re.search(pattern, out.stdout + out.stderr)
    return found.group(1) if found else None


def faces_on(shape, side):
    i, end = AXES.index(side[0]), side[2:]
    bb = shape.BoundBox
    at = (bb.XMin, bb.YMin, bb.ZMin)[i] if end == "min" else (bb.XMax, bb.YMax, bb.ZMax)[i]
    return [f"Face{k + 1}" for k, f in enumerate(shape.Faces) if all(abs(v.Point[i] - at) < 1e-6 for v in f.Vertexes)]


def beam(shape, spec):
    """Beam theory's answer when the part is a box fixed at one end and loaded across its length at the other, else None."""
    bb, fixed, side, d = shape.BoundBox, spec["fixed"], spec["force"]["side"], spec["force"]["direction"][1]
    size = {"x": bb.XLength, "y": bb.YLength, "z": bb.ZLength}
    box = len(shape.Solids) == 1 and len(shape.Faces) == 6 and abs(shape.Volume - bb.XLength * bb.YLength * bb.ZLength) <= 1e-6 * shape.Volume
    if not box or fixed[0] != side[0] or d == side[0]:
        return None
    L, h = size[side[0]], size[d]
    b = size[(set(AXES) - {side[0], d}).pop()]
    I = b * h**3 / 12
    F, E = float(spec["force"]["N"]), float(spec["material"]["E_MPa"])
    return {"case": "cantilever", "L_mm": L, "b_mm": b, "h_mm": h, "I_mm4": I,
            "tip_deflection_mm": F * L**3 / (3 * E * I), "mid_span_stress_MPa": 6 * F * (L / 2) / (b * h**2),
            "formulas": ["tip deflection = F·L³/(3·E·I)", "bending stress at mid-span = 6·F·(L/2)/(b·h²)", "I = b·h³/12"]}


def quality(fm):
    """Each tetrahedron's mean-ratio quality, 12·(3V)^(2/3)/Σl² over its corners: 1 for a regular one, 0 for a flat one."""
    q = []
    for e in fm.Volumes:
        p = [fm.getNodeById(n) for n in fm.getElementNodes(e)[:4]]
        a, b, c = p[1] - p[0], p[2] - p[0], p[3] - p[0]
        v = abs(a.dot(b.cross(c))) / 6
        s = sum((p[i] - p[j]).Length ** 2 for i in range(4) for j in range(i + 1, 4))
        q.append(12 * (3 * v) ** (2 / 3) / s)
    return {"min": min(q), "mean": sum(q) / len(q)}


def fit_at(pts, x0):
    n, sx, sy = len(pts), sum(p[0] for p in pts), sum(p[1] for p in pts)
    sxx, sxy = sum(p[0] ** 2 for p in pts), sum(p[0] * p[1] for p in pts)
    k = (n * sxy - sx * sy) / (n * sxx - sx**2)
    return (sy - k * sx) / n + k * x0


def solve(spec, shape, size, work, analytic):
    import FreeCAD
    import ObjectsFem
    from femmesh.gmshtools import GmshTools
    from femtools import ccxtools

    doc = FreeCAD.newDocument(f"fem{len(FreeCAD.listDocuments())}")
    part = doc.addObject("Part::Feature", "Part")
    part.Shape = shape
    an = ObjectsFem.makeAnalysis(doc, "Analysis")
    solver = ObjectsFem.makeSolverCalculiXCcxTools(doc, "CCX")
    solver.WorkingDir = os.path.join(work, f"mesh-{size:g}mm")
    os.makedirs(solver.WorkingDir, exist_ok=True)
    an.addObject(solver)
    mat = ObjectsFem.makeMaterialSolid(doc, "Material")
    card = mat.Material
    card.update({"Name": spec["material"]["name"], "YoungsModulus": f"{spec['material']['E_MPa']} MPa", "PoissonRatio": str(spec["material"]["nu"])})
    mat.Material = card
    an.addObject(mat)
    fixed = ObjectsFem.makeConstraintFixed(doc, "Fixed")
    fixed.References = [(part, f) for f in faces_on(shape, spec["fixed"])]
    an.addObject(fixed)
    f, d = spec["force"], spec["force"]["direction"]
    force = ObjectsFem.makeConstraintForce(doc, "Force")
    force.References = [(part, x) for x in faces_on(shape, f["side"])]
    force.Force = f"{f['N']} N"
    force.Direction = (part, [faces_on(shape, f"{d[1]}-max")[0]])  # that face's outward normal is +axis
    force.Reversed = d[0] == "-"
    an.addObject(force)
    mesh = ObjectsFem.makeMeshGmsh(doc, "Mesh")
    mesh.Shape = part
    mesh.CharacteristicLengthMax = f"{size} mm"
    mesh.ElementOrder = "2nd"
    an.addObject(mesh)
    doc.recompute()
    gt = GmshTools(mesh)
    gt.create_mesh()
    fm = mesh.FemMesh
    row = {"size_mm": size, "nodes": fm.NodeCount, "tetra": fm.TetraCount, "order": 2, "quality": quality(fm), "solved": False}
    fea = ccxtools.FemToolsCcx(an, solver)  # its run() would pick its own working dir, so its steps, in run()'s order
    fea.update_objects()
    fea.setup_working_dir(solver.WorkingDir)
    bins = {"gmsh_binary": gt.gmsh_bin}
    problem = fea.check_prerequisites()
    if problem:
        row["error"] = problem.strip()
        return row, None, bins
    fea.write_inp_file()
    if not fea.inp_file_name:
        row["error"] = "no CalculiX input file was written"
        return row, None, bins
    code = fea.ccx_run()
    bins["ccx_binary"] = fea.ccx_binary
    if code != 0:
        row["error"] = f"CalculiX exited {code}"
        return row, None, bins
    fea.load_results()
    res = [o for o in an.Group if o.isDerivedFrom("Fem::FemResultObject")]
    if not res:
        row["error"] = "CalculiX wrote no result"
        return row, None, bins
    row["solved"] = True
    r = res[0]
    nodes = r.Mesh.FemMesh.Nodes
    disp = dict(zip(r.NodeNumbers, r.DisplacementVectors))
    s_axis = dict(zip(r.NodeNumbers, getattr(r, f"NodeStress{f['side'][0].upper() * 2}")))
    bb, i, k, sign = shape.BoundBox, AXES.index(d[1]), AXES.index(f["side"][0]), -1 if d[0] == "-" else 1
    end = getattr(bb, f"{f['side'][0].upper()}{f['side'][2:].capitalize()}")
    tip = [disp[n][i] * sign for n, p in nodes.items() if abs(p[k] - end) < 1e-6]
    row["tip_deflection_mm"] = sum(tip) / len(tip)
    lo = getattr(bb, f"{f['side'][0].upper()}Min")
    L = analytic["L_mm"]
    row["mid_span_stress_MPa"] = []
    for end in ("min", "max"):
        at = getattr(bb, f"{d[1].upper()}{end.capitalize()}")
        pts = [(p[k], s_axis[n]) for n, p in nodes.items() if abs(p[i] - at) < 1e-6 and lo + 0.3 * L <= p[k] <= lo + 0.7 * L]
        row["mid_span_stress_MPa"].append({"side": f"{d[1]}-{end}", "value": fit_at(pts, lo + L / 2)})
    frd = sorted(glob.glob(os.path.join(solver.WorkingDir, "*.frd")))
    return row, frd[0] if frd else None, bins


def main(spec_path, out_path, work):
    try:
        spec = read_input(json.load(open(spec_path, encoding="utf-8")))
        import FreeCAD
        import Part

        shape = Part.read(spec["step"])
        if len(shape.Solids) != 1:
            raise Refused("unsupported", f"the STEP file holds {len(shape.Solids)} solids; a FEM job takes one")
        analytic = beam(shape, spec)
        if not analytic:
            raise Refused("unsupported", "no analytic check for this setup: only a box fixed on one end and loaded across its length "
                                         "on the other is checked against beam theory, and an unchecked result is not reported (L16 T2)")
        a, y = analytic, spec["material"]["yield_MPa"]
        root = 6 * float(spec["force"]["N"]) * a["L_mm"] / (a["b_mm"] * a["h_mm"] ** 2)
        if root >= y:
            raise Refused("unsupported", f"beam theory puts {root:.1f} MPa at the fixed end, at or above the material's yield {y} MPa: "
                                         "the part would yield, a linear elastic solve does not hold, so none is run (L16 T4 C3)")
        bb, data = shape.BoundBox, open(spec["step"], "rb").read()
        part = {"path": spec["step"], "sha256": hashlib.sha256(data).hexdigest(), "volume_mm3": shape.Volume,
                "bbox_mm": {"min": [bb.XMin, bb.YMin, bb.ZMin], "max": [bb.XMax, bb.YMax, bb.ZMax]}}
        out = {"part": part, "units": {"length": "mm", "force": "N", "stress": "MPa"}, "material": spec["material"],
               "constraints": [{"type": "fixed", "side": spec["fixed"], "faces": faces_on(shape, spec["fixed"])}],
               "loads": [{"type": "force", **{k: spec["force"][k] for k in ("side", "N", "direction")}, "faces": faces_on(shape, spec["force"]["side"])}],
               "solver": {"name": "CalculiX", "cad": "FreeCAD " + ".".join(FreeCAD.Version()[:3])},
               "assumptions": ASSUMPTIONS, "analytic": analytic, "mesh": []}
        frd = None
        for size in spec["mesh_mm"]:
            row, frd, bins = solve(spec, shape, float(size), work, analytic)
            out["mesh"].append(row)
            if not row["solved"]:
                raise Unsolved(row["error"])
        # the versions of the binaries that ran, not of ones beside FreeCAD's python (C8)
        out["solver"].update(bins, version=version(bins["ccx_binary"], ["-v"], r"Version (\S+)"),
                             mesher="Gmsh " + str(version(bins["gmsh_binary"], ["--version"], r"(\d+\.\d+\.\d+)")))
        if frd:
            data = open(frd, "rb").read()
            out["artifact"] = {"kind": "frd", "path": frd, "sha256": hashlib.sha256(data).hexdigest(), "bytes": len(data)}
    except Unsolved as e:
        out = {"error": {"code": "kernel_error", "message": f"the {out['mesh'][-1]['size_mm']:g} mm mesh did not solve: {e}"}, "mesh": out["mesh"]}
    except Refused as e:
        out = {"error": {"code": e.code, "message": str(e)}}
    except Exception as e:  # noqa: BLE001 - the job reports it as its error; the meshes solved so far stay on the record (C6)
        out = {"error": {"code": "kernel_error", "message": f"{type(e).__name__}: {e}"}, **({"mesh": out["mesh"]} if "out" in locals() else {})}
    json.dump(out, open(out_path, "w", encoding="utf-8"))


if __name__ == "__main__":
    main(*sys.argv[1:4])
