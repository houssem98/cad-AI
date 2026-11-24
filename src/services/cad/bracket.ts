// The fixed bracket of docs/loops/L11_FREECAD.md (pre-registered 2026-11-23) as operations, with its analytic oracle;
// shared by the bracket test (L11 T9) and the repeat run outside the gate (L11 T10), so both build the same part.
export const ORACLE_MM3 = 80 * 50 * 6 + 6 * 50 * 44 - 4 * Math.PI * 3.3 ** 2 * 6 - 2 * (5 ** 2 - (Math.PI * 5 ** 2) / 4) * 6; // 36314.53
export const mm = (value: number) => ({ value, unit: 'mm' });
export const op = (id: string, type: string, params: object, document = 'bracket') => ({
  id, target: { document }, type, params, preconditions: [], status: 'pending', result: null, verification: null, error: null,
});
export const BRACKET = [
  op('b0', 'new_part', { name: 'bracket' }),
  op('b1', 'sketch_rectangle', { plane: 'top', width: mm(80), height: mm(50), center: { x: mm(40), y: mm(25) } }),
  op('b2', 'extrude', { sketch: 'b1', depth: mm(6) }),
  op('b3', 'sketch_rectangle', { plane: 'top', offset: mm(6), width: mm(6), height: mm(50), center: { x: mm(3), y: mm(25) } }),
  op('b4', 'extrude', { sketch: 'b3', depth: mm(44) }),
  op('b5', 'hole', { diameter: mm(6.6), through_all: true, positions: [[20, 12.5], [20, 37.5], [60, 12.5], [60, 37.5]].map(([x, y]) => ({ x: mm(x), y: mm(y) })) }),
  op('b6', 'fillet', { edges: ['b2:edge:8', 'b2:edge:11'], radius: mm(5) }), // the base's two vertical edges at X = 80
  op('b7', 'assign_material', { material: 'aluminium_6061' }),
];

// What keeps a measured bracket from the oracle: volume within 1e-4 relative, an 80 x 50 x 50 box within 1e-3 mm, one solid.
export function oracleProblems(v: any): string[] {
  if (!v) return ['no measurement'];
  const out: string[] = [];
  if (!v.valid) out.push('not a valid solid');
  const rel = Math.abs(v.volume_mm3 - ORACLE_MM3) / ORACLE_MM3;
  if (!(rel <= 1e-4)) out.push(`volume ${v.volume_mm3} mm3 is ${rel.toExponential(2)} from the oracle`);
  (['x', 'y', 'z'] as const).forEach((a, i) => {
    const size = v.bbox_mm.max[a] - v.bbox_mm.min[a];
    if (!(Math.abs(size - [80, 50, 50][i]) <= 1e-3)) out.push(`${a} size ${size} mm`);
    if (!(Math.abs(v.bbox_mm.min[a]) <= 1e-3)) out.push(`${a} starts at ${v.bbox_mm.min[a]} mm, not at the origin`);
  });
  if (v.counts.solids !== 1) out.push(`${v.counts.solids} solids`);
  return out;
}
