"""L14 T1 holdout: writes evals/cadbench/holdout/tasks.json, the 8 CADBench tasks only the benchmark runner reads.
Every check value is computed here by hand formula, never measured from a kernel build.
Run: python evals/cadbench/holdout/make_tasks.py"""
import json
from collections import Counter
from math import cos, pi, radians, sin
from pathlib import Path

mm = lambda v: {"value": v, "unit": "mm"}
pt = lambda x, y: {"x": mm(x), "y": mm(y)}
def op(i, t, **p): return {"id": i, "type": t, "params": p}
r = lambda v, n=4: round(v, n)
g = lambda v: "%g" % v  # a number as the request writes it
disc = lambda d: pi * d ** 2 / 4  # area of a circle of diameter d
corner_loss = lambda rad: rad ** 2 - pi * rad ** 2 / 4  # area one fillet of radius rad takes off a square corner
corners = ["o3:edge:0", "o3:edge:3", "o3:edge:8", "o3:edge:11"]  # the four vertical edges of extruded rectangle o3 (evals/text2cad)
quad = lambda x, y: [(x, y), (-x, y), (-x, -y), (x, -y)]  # four points, one per quarter

# --- part: bearing housing (flange z 0..FT, boss on top, bore on Z) ---
F, FT, FR = 86, 10, 8            # flange side, thickness, corner radius
BD, BH = 62, 18                  # boss diameter, height above the flange
BORE, SEAT, SEAT_D = 35, 47, 14  # through bore, bearing seat diameter and depth from the boss end face
BOLT, BC = 9, 32                 # flange bolt hole diameter; centre offset from the bore axis in x and in y
H1 = FT + BH
assert SEAT_D < BH and SEAT < BD and BORE < SEAT and BC + BOLT / 2 < F / 2 - 1 and (2 * BC ** 2) ** 0.5 - BOLT / 2 > BD / 2
housing_vol = ((F * F - 4 * corner_loss(FR)) * FT + disc(BD) * BH - disc(BORE) * H1
               - (disc(SEAT) - disc(BORE)) * SEAT_D - 4 * disc(BOLT) * FT)
# flange bottom, flange top, 4 flat sides, 4 corner rounds, boss cylinder, boss end face, seat wall, seat shoulder, bore wall, 4 bolt walls
housing_faces = 1 + 1 + 4 + 4 + 1 + 1 + 1 + 1 + 1 + 4
housing_holes = 1 + 1 + 4  # bore, seat (a wider concave cylinder on the same axis), 4 bolt holes
housing_ref = [op("o1", "new_part", name="housing"),
               op("o2", "sketch_rectangle", plane="top", width=mm(F), height=mm(F)), op("o3", "extrude", sketch="o2", depth=mm(FT)),
               op("o4", "sketch_circle", plane="top", diameter=mm(BD), offset=mm(FT)), op("o5", "extrude", sketch="o4", depth=mm(BH)),
               op("o6", "hole", diameter=mm(BORE), through_all=True, positions=[pt(0, 0)]),
               op("o7", "hole", diameter=mm(SEAT), depth=mm(SEAT_D), positions=[pt(0, 0)]),
               op("o8", "hole", diameter=mm(BOLT), through_all=True, positions=[pt(x, y) for x, y in quad(BC, BC)]),
               op("o9", "fillet", edges=corners, radius=mm(FR))]

# --- part: mounting plate with slots ---
L2, W2, T2 = 180, 120, 8
SW, SL = 9, 30   # slot width, overall length end to end
SX, SY = 60, 40  # slot centre offsets from the plate centre
CB = 32          # central hole
assert SX + SL / 2 < L2 / 2 and SY + SW / 2 < W2 / 2 and SX - SL / 2 > CB / 2
slot_area = (SL - SW) * SW + disc(SW)  # straight middle plus two half circles
plate2_vol = (L2 * W2 - 4 * slot_area - disc(CB)) * T2
plate2_faces = 6 + 4 * 4 + 1  # the plate's 6 faces; per slot 2 flat walls and 2 half-cylinder ends; the central hole wall
plate2_holes = 1              # slot ends turn half a circle, so they are not holes
plate2_ref = [op("o1", "new_part", name="motor_plate"),
              op("o2", "sketch_rectangle", plane="top", width=mm(L2), height=mm(W2)), op("o3", "extrude", sketch="o2", depth=mm(T2))]
for k, (x, y) in enumerate(quad(SX, SY)):
    plate2_ref += [op("o%d" % (4 + 2 * k), "sketch_rectangle", plane="top", width=mm(SL - SW), height=mm(SW), center=pt(x, y)),
                   op("o%d" % (5 + 2 * k), "cut", sketch="o%d" % (4 + 2 * k), depth=mm(T2), through_all=True)]
plate2_ref += [op("o12", "hole", diameter=mm(SW), through_all=True,
                  positions=[pt(x + s * (SL - SW) / 2, y) for x, y in quad(SX, SY) for s in (-1, 1)]),
               op("o13", "hole", diameter=mm(CB), through_all=True, positions=[pt(0, 0)])]

# --- edit: modify a pattern (4 bolt holes become 8 on the same pitch circle) ---
FD, FTK, FB = 140, 16, 60
PCD, OLD, NEW = 110, 13.5, 11
on_pcd = lambda deg: pt(round(PCD / 2 * cos(radians(deg)), 6) + 0.0, round(PCD / 2 * sin(radians(deg)), 6) + 0.0)
assert PCD / 2 + OLD / 2 < FD / 2 and PCD / 2 - OLD / 2 > FB / 2 and PCD * sin(pi / 8) > NEW
flange_base = [op("o1", "new_part", name="flange"), op("o2", "sketch_circle", plane="top", diameter=mm(FD)),
               op("o3", "extrude", sketch="o2", depth=mm(FTK)), op("o4", "hole", diameter=mm(FB), through_all=True, positions=[pt(0, 0)])]
flange_start = flange_base + [op("o5", "hole", diameter=mm(OLD), through_all=True, positions=[on_pcd(a) for a in (0, 90, 180, 270)])]
flange_ref = flange_base + [op("o5", "hole", diameter=mm(NEW), through_all=True, positions=[on_pcd(a) for a in (0, 90, 180, 270)]),
                            op("o6", "hole", diameter=mm(NEW), through_all=True, positions=[on_pcd(a) for a in (45, 135, 225, 315)])]
flange_vol = (disc(FD) - disc(FB) - 8 * disc(NEW)) * FTK
flange_faces = 2 + 1 + 1 + 8  # two flat faces, outside cylinder, bore wall, 8 bolt walls

# --- edit: repair a failed feature (a pocket sketched on the top face, cut outward into air) ---
L4, W4, T4 = 120, 70, 25
HD4, HE4 = 9, 10        # corner holes, centre in from both edges
PL, PW, PD = 70, 36, 10  # pocket length, width, depth
assert PL / 2 < L4 / 2 - HE4 - HD4 / 2 and PD < T4
block_base = [op("o1", "new_part", name="base_block"),
              op("o2", "sketch_rectangle", plane="top", width=mm(L4), height=mm(W4)), op("o3", "extrude", sketch="o2", depth=mm(T4)),
              op("o4", "hole", diameter=mm(HD4), through_all=True, positions=[pt(x, y) for x, y in quad(L4 / 2 - HE4, W4 / 2 - HE4)])]
block_start = block_base + [op("o5", "sketch_rectangle", plane="top", width=mm(PL), height=mm(PW), offset=mm(T4)),
                            op("o6", "cut", sketch="o5", depth=mm(PD))]  # goes +Z from z = T4: removes nothing, so it fails
block_ref = block_base + [op("o5", "sketch_rectangle", plane="top", width=mm(PL), height=mm(PW), offset=mm(T4 - PD)),
                          op("o6", "cut", sketch="o5", depth=mm(PD))]
block_vol = L4 * W4 * T4 - 4 * disc(HD4) * T4 - PL * PW * PD
block_faces = 6 + 4 + 1 + 4  # the block's 6 faces, 4 hole walls, pocket floor and 4 pocket walls

# --- drawing: reconstruct from a DXF (stepped guide block, profile on the front plane, extruded along Y) ---
GL, GW, GH = 110, 50, 30  # length X, width Y, height Z
GT, GS = 16, 74           # base thickness; x where the raised end block starts
G9, G11 = 9, 11
guide_pts = [(0, 0), (GL, 0), (GL, GH), (GS, GH), (GS, GT), (0, GT)]
g9x, g11x = (20, 50), (GS + GL) / 2
assert max(g9x) + G9 / 2 < GS and min(g9x) - G9 / 2 > 0 and g11x - G11 / 2 > GS
guide_area = GL * GT + (GL - GS) * (GH - GT)
assert 2 * guide_area == sum(x0 * y1 - x1 * y0 for (x0, y0), (x1, y1) in zip(guide_pts, guide_pts[1:] + guide_pts[:1]))  # shoelace
guide_vol = guide_area * GW - len(g9x) * disc(G9) * GT - disc(G11) * GH
guide_faces = 6 + 2 + 3  # 6 profile sides, 2 end caps, 3 hole walls
guide_ops = [op("o1", "new_part", name="guide_block"),
             op("o2", "sketch_polyline", plane="front", points=[pt(x, y) for x, y in guide_pts]),
             op("o3", "extrude", sketch="o2", depth=mm(GW)),  # the front plane's normal is -Y: the block spans y = -GW..0
             op("o4", "hole", diameter=mm(G9), through_all=True, positions=[pt(x, -GW / 2) for x in g9x]),
             op("o5", "hole", diameter=mm(G11), through_all=True, positions=[pt(g11x, -GW / 2)])]

# --- drawing: dimensioned drawing of a cover plate ---
L6, W6, T6 = 140, 84, 12
BORE6, BH6, DH6, E6 = 42, 11, 6, 14
PX, PY = L6 - 2 * E6, W6 - 2 * E6  # centre distances between the 11 mm holes
cover_start = [op("o1", "new_part", name="cover_plate"),
               op("o2", "sketch_rectangle", plane="top", width=mm(L6), height=mm(W6)), op("o3", "extrude", sketch="o2", depth=mm(T6)),
               op("o4", "hole", diameter=mm(BORE6), through_all=True, positions=[pt(0, 0)]),
               op("o5", "hole", diameter=mm(BH6), through_all=True, positions=[pt(x, y) for x, y in quad(PX / 2, PY / 2)]),
               op("o6", "hole", diameter=mm(DH6), through_all=True, positions=[pt(-PX / 2, 0), pt(PX / 2, 0)])]
assert PY / 2 - BH6 / 2 - DH6 / 2 > 0 and PX / 2 - DH6 / 2 > BORE6 / 2

# --- assembly: plate and four cap screws ---
L7, W7, T7 = 110, 70, 12
HD7, HX7, HY7 = 9, 40, 22
HEAD_D, HEAD_H, SHANK_D, SHANK_L = 13, 8, 8, 30
assert SHANK_D < HD7 and HX7 + HEAD_D / 2 < L7 / 2 and HY7 + HEAD_D / 2 < W7 / 2 and 2 * HY7 > HEAD_D  # no overlap: interference 0
screw_check = lambda x, y: {"size_mm": [HEAD_D, HEAD_D, HEAD_H + SHANK_L], "volume_mm3": r(disc(HEAD_D) * HEAD_H + disc(SHANK_D) * SHANK_L),
                            "holes": 0, "min_faces": 5,  # head top, head cylinder, head underside, shank cylinder, shank end
                            "bbox_mm": {"min": [x - HEAD_D / 2, y - HEAD_D / 2, T7 - SHANK_L], "max": [x + HEAD_D / 2, y + HEAD_D / 2, T7 + HEAD_H]}}
screws = {"screw%d" % (k + 1): (x, y) for k, (x, y) in enumerate(quad(HX7, HY7))}
assembly_checks = {"plate": {"size_mm": [L7, W7, T7], "volume_mm3": r(L7 * W7 * T7 - 4 * disc(HD7) * T7), "holes": 4, "min_faces": 6 + 4,
                             "bbox_mm": {"min": [-L7 / 2, -W7 / 2, 0], "max": [L7 / 2, W7 / 2, T7]}},
                   **{n: screw_check(x, y) for n, (x, y) in screws.items()}}
screw_words = "; ".join("%s in the hole at x = %s, y = %s mm" % (n, g(x), g(y)) for n, (x, y) in screws.items())

# --- reliability: resume a multi-operation job (fixture clamp plate) ---
L8, W8, T8, CR8 = 140, 70, 15, 10
WL, WW = 56, 26
HD8, HX8, HY8 = 6.6, 55, 22
assert WL / 2 < HX8 - HD8 / 2 and HY8 + HD8 / 2 < W8 / 2
clamp_vol = (L8 * W8 - 4 * corner_loss(CR8) - WL * WW - 4 * disc(HD8)) * T8
clamp_faces = 2 + 4 + 4 + 4 + 4  # top, bottom, 4 flat sides, 4 corner rounds, 4 window walls, 4 hole walls
clamp_ref = [op("o1", "new_part", name="clamp_plate"),
             op("o2", "sketch_rectangle", plane="top", width=mm(L8), height=mm(W8)), op("o3", "extrude", sketch="o2", depth=mm(T8)),
             op("o4", "sketch_rectangle", plane="top", width=mm(WL), height=mm(WW)), op("o5", "cut", sketch="o4", depth=mm(T8), through_all=True),
             op("o6", "hole", diameter=mm(HD8), through_all=True, positions=[pt(x, y) for x, y in quad(HX8, HY8)]),
             op("o7", "fillet", edges=corners, radius=mm(CR8))]

tasks = [
  {"id": "flanged-bearing-housing", "category": "part", "task": "Bearing housing",
   "request": f"A flanged bearing housing for a 6204 ball bearing, made as one solid. The flange is a square plate {g(F)} mm by {g(F)} mm and {g(FT)} mm thick; its four corner edges that run through the {g(FT)} mm thickness are rounded to a {g(FR)} mm radius. A cylindrical boss {g(BD)} mm in diameter stands on one {g(F)} by {g(F)} face of the flange, centred on it, and rises {g(BH)} mm above that face, so the housing is {g(H1)} mm tall overall. A {g(BORE)} mm diameter bore runs through the whole housing on the boss axis. The bearing seat is a {g(SEAT)} mm diameter counterbore on the same axis, {g(SEAT_D)} mm deep, measured from the free end face of the boss. The flange has four {g(BOLT)} mm through holes parallel to the bore, one near each corner, with centres on a {g(2 * BC)} mm square centred on the bore axis, so each centre is {g(F / 2 - BC)} mm in from both adjacent flange edges.",
   "expect": "part", "checks": {"size_mm": [F, F, H1], "volume_mm3": r(housing_vol), "holes": housing_holes, "min_faces": housing_faces},
   "reference": housing_ref},
  {"id": "slotted-motor-plate", "category": "part", "task": "Mounting plate with slots",
   "request": f"A motor mounting plate {g(L2)} mm long, {g(W2)} mm wide and {g(T2)} mm thick, with a {g(CB)} mm diameter through hole at its centre and four straight through slots with fully rounded ends, for belt adjustment. Each slot is {g(SW)} mm wide and {g(SL)} mm long overall from end to end, with its length parallel to the {g(L2)} mm edges. The slot centres are {g(SX)} mm either side of the plate centre along the length and {g(SY)} mm either side of it across the width, one slot in each quarter of the plate.",
   "expect": "part", "checks": {"size_mm": [L2, W2, T2], "volume_mm3": r(plate2_vol), "holes": plate2_holes, "min_faces": plate2_faces},
   "reference": plate2_ref},

  {"id": "flange-bolt-pattern-edit", "category": "edit", "task": "Modify a pattern",
   "start": flange_start,
   "request": f"This flange is {g(FD)} mm in outside diameter and {g(FTK)} mm thick, with a {g(FB)} mm centre bore and four {g(OLD)} mm through bolt holes equally spaced on a {g(PCD)} mm pitch circle. Change the bolt pattern to eight {g(NEW)} mm through holes equally spaced on the same {g(PCD)} mm pitch circle, four of them centred where the existing four holes are. Keep the outside diameter, the thickness and the bore as they are.",
   "expect": "part", "keeps_start": True,
   "checks": {"size_mm": [FD, FD, FTK], "volume_mm3": r(flange_vol), "holes": 1 + 8, "min_faces": flange_faces},
   "reference": flange_ref},
  {"id": "repair-reversed-pocket", "category": "edit", "task": "Repair a failed feature",
   "start": block_start, "start_fails": ["o6"],
   "request": f"This base block is {g(L4)} mm by {g(W4)} mm by {g(T4)} mm, with four {g(HD4)} mm through holes, each centre {g(HE4)} mm in from both adjacent edges. Its last feature, a rectangular pocket in the upper {g(L4)} by {g(W4)} face (the face the pocket's sketch lies on), failed to build. Repair it so the pocket is cut down into the block from that face: {g(PL)} mm long parallel to the {g(L4)} mm edges, {g(PW)} mm wide and {g(PD)} mm deep, centred on the face, with a flat floor and square corners. Keep the block and its four holes as they are.",
   "expect": "part", "keeps_start": True,  # every start id except the failed o6 stays (README)
   "checks": {"size_mm": [L4, W4, T4], "volume_mm3": r(block_vol), "holes": 4, "min_faces": block_faces},
   "reference": block_ref},

  {"id": "rebuild-from-dxf", "category": "drawing", "task": "Reconstruct a part from vector drawings",
   "input": {"drawing_of": guide_ops},
   "request": "Build the part shown in this DXF drawing as one solid. The drawing has front, top and right views in third-angle projection at 1:1 scale in millimetres. The dimensioned values are exact; every size and position that carries no dimension is taken from the drawn geometry, which is exactly to scale.",
   "expect": "part", "checks": {"size_mm": [GL, GW, GH], "volume_mm3": r(guide_vol), "holes": 3, "min_faces": guide_faces},
   "reference": guide_ops},
  {"id": "dimensioned-cover-drawing", "category": "drawing", "task": "Generate a dimensioned drawing",
   "start": cover_start,
   "request": f"Make a dimensioned drawing of this cover plate as a DXF file at 1:1 scale in millimetres, with three views named front, top and right in third-angle projection. The plate is {g(L6)} mm long, {g(W6)} mm wide and {g(T6)} mm thick, with a {g(BORE6)} mm through bore at its centre, four {g(BH6)} mm through holes with centres {g(E6)} mm in from both adjacent edges ({g(PX)} mm apart along the length and {g(PY)} mm apart across the width), and two {g(DH6)} mm through holes on the plate's long centre line, each centre {g(E6)} mm in from a short edge. Dimension at least the overall length, width and thickness; the bore diameter; the {g(BH6)} mm and {g(DH6)} mm hole diameters; the {g(PX)} mm and {g(PY)} mm centre distances between the {g(BH6)} mm holes; and the {g(E6)} mm distance from an edge to the nearest {g(BH6)} mm hole centre.",
   "expect": "drawing", "checks": {"format": "dxf", "views": ["front", "top", "right"], "size_mm": [L6, W6, T6], "holes": 1 + 4 + 2,
                                   "hole_diameters_mm": sorted([BORE6] + [BH6] * 4 + [DH6] * 2),
                                   "dimensions_mm": [L6, W6, T6, BORE6, BH6, DH6, PX, PY, E6]}},

  {"id": "plate-and-cap-screws", "category": "assembly", "task": "Assemble plate and fasteners",
   "request": f"Make an assembly of five parts named plate, {', '.join(list(screws)[:-1])} and {list(screws)[-1]}, all in one coordinate system in millimetres. The plate is {g(L7)} mm long along X, {g(W7)} mm wide along Y and {g(T7)} mm thick, centred on the Z axis, from z = 0 to z = {g(T7)} mm, with four {g(HD7)} mm through holes along Z at x = ±{g(HX7)} mm, y = ±{g(HY7)} mm. Each screw is a simplified M8 socket head cap screw made as one solid: a {g(HEAD_D)} mm diameter head {g(HEAD_H)} mm tall on a coaxial {g(SHANK_D)} mm diameter shank {g(SHANK_L)} mm long. Each screw stands in one plate hole, coaxial with it, with the underside of its head seated on the plate's top face at z = {g(T7)} mm, so the head spans z = {g(T7)} to {g(T7 + HEAD_H)} mm and the shank z = {g(T7 - SHANK_L)} to {g(T7)} mm: {screw_words}.",
   "expect": "assembly", "checks": {"components": assembly_checks, "interference_mm3": 0}},

  {"id": "resume-interrupted-job", "category": "reliability", "task": "Resume a multi-operation job after interruption",
   "fault": {"kind": "interrupt", "at": 5},
   "request": f"A fixture clamp plate {g(L8)} mm long, {g(W8)} mm wide and {g(T8)} mm thick. Round its four corner edges that run through the {g(T8)} mm thickness to a {g(CR8)} mm radius. Cut a rectangular through window at the centre of the plate, {g(WL)} mm long parallel to the {g(L8)} mm edges and {g(WW)} mm wide, with square corners. Add four {g(HD8)} mm through holes with centres {g(HX8)} mm either side of the plate centre along the length and {g(HY8)} mm either side of it across the width.",
   "expect": "part", "checks": {"size_mm": [L8, W8, T8], "volume_mm3": r(clamp_vol), "holes": 4, "min_faces": clamp_faces},
   "reference": clamp_ref},
]

out = Path(__file__).parent / "tasks.json"
with open(out, "w", encoding="utf8", newline="\n") as f:
    f.write("[\n" + ",\n".join("  " + json.dumps(t) for t in tasks) + "\n]\n")
print(len(tasks), Counter(t["category"] for t in tasks))
