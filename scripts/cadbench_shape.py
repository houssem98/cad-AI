"""L14 T4 (council C3, C4, C10): how far a measured part is from its reference, free of placement and orientation.

For each of the 24 proper rotations whose box matches the reference's box within 0.05 mm, the measured solid is rotated, its box
moved onto the reference's box, and the kernel measures the volume of their symmetric difference; the smallest is the answer.
A mirrored hole pattern, a shifted step or a thinner wall keep volume and box but not the space they fill.

  python scripts/cadbench_shape.py <measured.step> <reference.step>   prints {"difference_mm3": d, "area_mm2": a}"""
import json
import sys
from itertools import product

from build123d import Location, import_step


def rotations():
    seen = {}
    for angles in product((0, 90, 180, 270), repeat=3):
        loc = Location((0, 0, 0), angles)
        t = loc.wrapped.Transformation()
        key = tuple(round(t.Value(i, j)) for i in (1, 2, 3) for j in (1, 2, 3))
        seen.setdefault(key, loc)
    return list(seen.values())  # 24


def difference(measured, reference):
    rb = reference.bounding_box()
    best = None
    for loc in rotations():
        m = measured.moved(loc)
        mb = m.bounding_box()
        if any(abs(a - b) > 0.05 for a, b in zip(mb.size, rb.size)):
            continue
        m = m.moved(Location(rb.min - mb.min))
        d = (m - reference).volume + (reference - m).volume
        best = d if best is None else min(best, d)
    return best


if __name__ == "__main__":
    measured, reference = (import_step(p) for p in sys.argv[1:3])
    d = difference(measured, reference)
    print(json.dumps({"difference_mm3": d, "area_mm2": reference.area}))
