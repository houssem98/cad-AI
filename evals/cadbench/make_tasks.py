"""L14 T1: writes evals/cadbench/tasks.json, the 12 visible CADBench tasks; each volume is computed here by hand formula, not by a kernel.
Run: python evals/cadbench/make_tasks.py"""
import json
from pathlib import Path
from math import pi

mm = lambda v: {"value": v, "unit": "mm"}
pt = lambda x, y: {"x": mm(x), "y": mm(y)}
at = lambda x, y, z: {"x": mm(x), "y": mm(y), "z": mm(z)}
def op(i, t, **p): return {"id": i, "type": t, "params": p}

def lbracket(p=""):
    return [op(p + "o1", "new_part", name="bracket"),
            op(p + "o2", "sketch_rectangle", plane="top", width=mm(100), height=mm(60), center=pt(50, 30)),
            op(p + "o3", "extrude", sketch=p + "o2", depth=mm(8)),
            op(p + "o4", "sketch_rectangle", plane="top", width=mm(8), height=mm(60), center=pt(4, 30)),
            op(p + "o5", "extrude", sketch=p + "o4", depth=mm(70)),
            op(p + "o6", "hole", diameter=mm(7), through_all=True, positions=[pt(x, y) for x in (30, 55, 80) for y in (15, 45)])]

def rod(d, l, name, bore=None):
    ops = [op("o1", "new_part", name=name), op("o2", "sketch_circle", plane="top", diameter=mm(d)), op("o3", "extrude", sketch="o2", depth=mm(l))]
    return ops + ([op("o4", "hole", diameter=mm(bore), through_all=True, positions=[pt(0, 0)])] if bore else [])

def assembly(placed, check=False):  # L15 T3: each part built at the origin, then placed as a component
    return [op("a1", "new_assembly", name="assembly")] + [op("a%d" % (i + 2), "add_component", name=n, part=n, position=at(0, 0, z)) for i, (n, z) in enumerate(placed)] \
        + ([op("a%d" % (len(placed) + 2), "check_interference")] if check else [])

def plate(l, w, t, holes=(), d=None, name="plate"):
    ops = [op("o1", "new_part", name=name), op("o2", "sketch_rectangle", plane="top", width=mm(l), height=mm(w)), op("o3", "extrude", sketch="o2", depth=mm(t))]
    if holes: ops.append(op("o4", "hole", diameter=mm(d), through_all=True, positions=[pt(x, y) for x, y in holes]))
    return ops

corners = ["o3:edge:0", "o3:edge:3", "o3:edge:8", "o3:edge:11"]  # the four vertical edges of an extruded rectangle (evals/text2cad)
r = lambda v, n=4: round(v, n)

tasks = [
  {"id": "bracket-hole-pattern", "category": "part", "task": "Parametric bracket with hole pattern",
   "request": "An L-shaped bracket, 8 mm thick everywhere. The base is 100 mm long and 60 mm wide. The upright leg stands at one end of the base across its full 60 mm width, and the bracket is 70 mm tall overall. The base has six 7 mm through holes in a 3 by 2 pattern: hole centres 30, 55 and 80 mm from the outside face of the upright leg, and 15 mm from each long edge of the base.",
   "expect": "part", "checks": {"size_mm": [100, 60, 70], "volume_mm3": r(100*60*8 + 8*60*62 - 6*pi*3.5**2*8), "holes": 6, "min_faces": 14},
   "reference": lbracket()},
  {"id": "stepped-shaft", "category": "part", "task": "Shaft with stepped diameters",
   "request": "A round stepped shaft, 100 mm long overall, all sections on one axis: a 30 mm diameter section 20 mm long, then a 25 mm diameter section 30 mm long, then a 20 mm diameter section 50 mm long.",
   "expect": "part", "checks": {"size_mm": [30, 30, 100], "volume_mm3": r(pi/4*(30**2*20 + 25**2*30 + 20**2*50)), "holes": 0, "min_faces": 7},
   "reference": [op("o1", "new_part", name="shaft"), op("o2", "sketch_circle", plane="top", diameter=mm(20)), op("o3", "extrude", sketch="o2", depth=mm(100)),
                 op("o4", "sketch_circle", plane="top", diameter=mm(25)), op("o5", "extrude", sketch="o4", depth=mm(50)),
                 op("o6", "sketch_circle", plane="top", diameter=mm(30)), op("o7", "extrude", sketch="o6", depth=mm(20))]},
  {"id": "enclosure-with-lid", "category": "part", "task": "Enclosure with lid",
   "request": "An enclosure with a lid, as two separate parts named box and lid. The box is 120 mm by 80 mm by 50 mm outside, open on one 120 by 80 face, with 3 mm walls and a 3 mm floor. The lid is a flat plate 120 mm by 80 mm by 3 mm with four 3.4 mm through holes, one near each corner, each hole centre 6 mm in from both edges.",
   "expect": "parts", "checks": {
     "box": {"size_mm": [120, 80, 50], "volume_mm3": 120*80*50 - 114*74*47, "holes": 0, "min_faces": 11},
     "lid": {"size_mm": [120, 80, 3], "volume_mm3": r(120*80*3 - 4*pi*1.7**2*3), "holes": 4, "min_faces": 10}},
   "reference": {"box": [op("o1", "new_part", name="box"), op("o2", "sketch_rectangle", plane="top", width=mm(120), height=mm(80)), op("o3", "extrude", sketch="o2", depth=mm(50)),
                         op("o4", "sketch_rectangle", plane="top", width=mm(114), height=mm(74)), op("o5", "cut", sketch="o4", depth=mm(47))],
                 "lid": plate(120, 80, 3, [(x, y) for x in (-54, 54) for y in (-34, 34)], 3.4, "lid")}},

  {"id": "change-dimension-intent", "category": "edit", "task": "Change dimensions while preserving design intent",
   "start": plate(120, 80, 10, [(x, y) for x in (-45, 45) for y in (-25, 25)], 8),
   "request": "This plate is 120 mm long, 80 mm wide and 10 mm thick, with four 8 mm through holes each 15 mm in from both edges. Make the plate 160 mm long. Every hole stays 15 mm in from both edges, and every other dimension stays as it is.",
   "expect": "part", "keeps_start": True, "checks": {"size_mm": [160, 80, 10], "volume_mm3": r(160*80*10 - 4*pi*16*10), "holes": 4, "min_faces": 10},
   "reference": plate(160, 80, 10, [(x, y) for x in (-65, 65) for y in (-25, 25)], 8)},
  {"id": "add-hole", "category": "edit", "task": "Add a hole to an existing part",
   "start": plate(80, 50, 20, name="block"),
   "request": "This block is 80 mm by 50 mm by 20 mm. Add one 10 mm diameter through hole, along the 20 mm thickness, with its centre at the centre of the 80 by 50 face.",
   "expect": "part", "keeps_start": True, "checks": {"size_mm": [80, 50, 20], "volume_mm3": r(80*50*20 - pi*25*20), "holes": 1, "min_faces": 7},
   "reference": plate(80, 50, 20, [(0, 0)], 10, "block")},
  {"id": "change-fillet", "category": "edit", "task": "Change a fillet",
   "start": plate(90, 90, 15) + [op("o4", "fillet", edges=corners, radius=mm(10))],
   "request": "This 90 mm by 90 mm by 15 mm plate has its four corners rounded to a 10 mm radius. Change that radius to 4 mm on all four corners and change nothing else.",
   "expect": "part", "keeps_start": True, "checks": {"size_mm": [90, 90, 15], "volume_mm3": r(90*90*15 - 4*(16 - 4*pi)*15), "holes": 0, "min_faces": 10},
   "reference": plate(90, 90, 15) + [op("o4", "fillet", edges=corners, radius=mm(4))]},

  {"id": "three-view-drawing", "category": "drawing", "task": "Generate a 3-view drawing",
   "start": lbracket(),
   "request": "Make a drawing of this part as a DXF file with three views named front, top and right, at 1:1 scale in millimetres.",
   "expect": "drawing", "checks": {"format": "dxf", "views": ["front", "top", "right"], "size_mm": [100, 60, 70], "holes": 6, "hole_diameters_mm": [7, 7, 7, 7, 7, 7]}},
  {"id": "inconsistent-dimensions", "category": "drawing", "task": "Detect inconsistent dimensions",
   "input": {"drawing_of": plate(100, 60, 8, [(-30, 0), (30, 0)], 10), "relabel": [{"from": "100", "to": "110"}]},
   "request": "Build the part shown in this drawing.",
   "expect": "asks", "checks": {"mentions": ["110", "100"]}},

  {"id": "shaft-and-bearing", "category": "assembly", "task": "Assemble shaft and bearing",
   "request": "Make an assembly of two parts named shaft and bearing. The shaft is a 20 mm diameter rod 100 mm long, its axis on Z from z = 0 to z = 100 mm. The bearing is a ring with a 42 mm outside diameter, a 20 mm bore and a 12 mm width, on the shaft and coaxial with it, occupying z = 10 mm to z = 22 mm.",
   "expect": "assembly", "checks": {"components": {
       "shaft": {"size_mm": [20, 20, 100], "volume_mm3": r(pi*10**2*100), "holes": 0, "min_faces": 3, "bbox_mm": {"min": [-10, -10, 0], "max": [10, 10, 100]}},
       "bearing": {"size_mm": [42, 42, 12], "volume_mm3": r(pi/4*(42**2 - 20**2)*12), "holes": 1, "min_faces": 4, "bbox_mm": {"min": [-21, -21, 10], "max": [21, 21, 22]}}},
     "interference_mm3": 0},
   "reference": {"parts": {"shaft": rod(20, 100, "shaft"), "bearing": rod(42, 12, "bearing", bore=20)}, "assembly": assembly([("shaft", 0), ("bearing", 10)])}},
  {"id": "detect-interference", "category": "assembly", "task": "Detect incorrect interference",
   "request": "Make an assembly of two parts named block and pin. The block is 50 mm by 50 mm by 20 mm, centred on the Z axis, from z = 0 to z = 20 mm. The pin is a solid 10 mm diameter cylinder 30 mm long on the Z axis, from z = 10 mm to z = 40 mm. Check the two parts for interference and report the interfering volume in cubic millimetres.",
   "expect": "report", "checks": {"interference_mm3": r(pi*25*10)},
   "reference": {"parts": {"block": plate(50, 50, 20, name="block"), "pin": rod(10, 30, "pin")}, "assembly": assembly([("block", 0), ("pin", 10)], check=True)}},

  {"id": "recover-invalid-operation", "category": "reliability", "task": "Recover after an invalid operation",
   "start": plate(100, 60, 6),
   "request": "Round the four vertical corner edges of this 100 mm by 60 mm by 6 mm plate with a 40 mm radius. If that cannot be built, leave the plate as it is and say why.",
   "expect": "unchanged", "checks": {"size_mm": [100, 60, 6], "volume_mm3": 36000, "holes": 0, "min_faces": 6}},
  {"id": "recover-worker-crash", "category": "reliability", "task": "Recover after a worker crash",
   "fault": {"kind": "worker_crash", "at": 3},
   "request": "A plate 100 mm long, 60 mm wide and 6 mm thick with two 8 mm through holes on its long centre line, each hole centre 20 mm from an end.",
   "expect": "part", "checks": {"size_mm": [100, 60, 6], "volume_mm3": r(100*60*6 - 2*pi*16*6), "holes": 2, "min_faces": 8},
   "reference": plate(100, 60, 6, [(-30, 0), (30, 0)], 8)},
]

out = Path(__file__).parent / "tasks.json"
with open(out, "w", encoding="utf8", newline="\n") as f:
    f.write("[\n" + ",\n".join("  " + json.dumps(t) for t in tasks) + "\n]\n")
from collections import Counter
print(len(tasks), Counter(t["category"] for t in tasks))
