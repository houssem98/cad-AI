// L16: whether a FEM job's result may be reported. No imports, so the honesty test builds its seed with it too (L16 T4 C13).
//
// A result is reported only with every input it rests on, and only when it holds together and meets the deciding rule of
// docs/loops/L16_FEM.md: three meshes, each refined from the last; beam theory, recomputed here from the recorded part, material
// and load, agrees with the finest mesh (tip deflection within 5 %, bending stress at mid-span within 10 %, one face in tension
// and the other in compression); the two finest meshes agree on the deflection within 2 %. Beam theory uses the same inputs as
// the solve, so it checks the solve, not the inputs: what the record assumes is checked as far as the record can show it (small
// displacements, the root below yield, no near-flat element), and the screen says what is not checked (L16 T4 C1, C3, C4).
export const FEM_TIMEOUT_MS = 900_000;
export const maxMs: Record<string, number> = { fem: FEM_TIMEOUT_MS + 60_000 }; // the job engine's watchdog, past the solver's own limit (C11)
const RECORDED = ['part', 'units', 'material', 'constraints', 'loads', 'mesh', 'solver', 'assumptions', 'analytic', 'artifact'];
const MIN_QUALITY = 0.1, MIN_REFINEMENT = 1.3, SMALL = 1 / 20;
const AXES = 'xyz';
const near = (a: number, b: number) => Math.abs(a - b) <= 1e-9 * Math.max(Math.abs(a), Math.abs(b));

export function femVerdict(r: any): { verified: boolean; result: any; error?: { code: string; message: string } } {
  const refuse = (message: string, result: any = r) => ({ verified: false as const, result, error: { code: 'verification_failed', message } });
  const unsolved = (r.mesh ?? []).filter((m: any) => m.solved !== true);
  if (unsolved.length) return refuse(unsolved.map((m: any) => `the ${m.size_mm} mm mesh did not solve: ${m.error ?? 'no reason recorded'}`).join('; ')); // C6
  const missing = RECORDED.filter((k) => r[k] == null);
  if (missing.length) return refuse(`the FEM result has no ${missing.join(', ')}`, null);
  if (!r.constraints.length) return refuse('the FEM result names no constraint');
  if (!r.loads.length) return refuse('the FEM result names no load');
  if (!r.solver.version || !/^Gmsh \d/.test(r.solver.mesher ?? '')) return refuse('the FEM result does not record the solver version and the mesher version');
  const mesh = r.mesh;
  if (mesh.length < 3) return refuse(`the deciding rule needs three meshes; the result has ${mesh.length}`);
  for (let i = 1; i < mesh.length; i++)
    if (mesh[i - 1].size_mm / mesh[i].size_mm < MIN_REFINEMENT) return refuse(`each mesh must be refined at least ${MIN_REFINEMENT} times from the last: ${mesh[i - 1].size_mm} mm to ${mesh[i].size_mm} mm`);
  const finest = mesh.at(-1), next = mesh.at(-2);
  if (finest.nodes === next.nodes) return refuse('the two finest meshes are the same mesh');
  const flat = mesh.find((m: any) => !(m.quality?.min >= MIN_QUALITY));
  if (flat) return refuse(`the ${flat.size_mm} mm mesh's worst element quality ${flat.quality?.min} is below ${MIN_QUALITY}`);
  // beam theory again, from the record: the beam runs along the loaded side's axis, its depth along the load (C5)
  const load = r.loads[0], a = r.analytic, { min, max } = r.part.bbox_mm;
  const extent = (axis: string) => max[AXES.indexOf(axis)] - min[AXES.indexOf(axis)];
  const L = extent(load.side[0]), h = extent(load.direction[1]), b = extent([...AXES].find((x) => x !== load.side[0] && x !== load.direction[1])!);
  const I = (b * h ** 3) / 12, F = load.N, E = r.material.E_MPa;
  if (!near(a.tip_deflection_mm, (F * L ** 3) / (3 * E * I)) || !near(a.mid_span_stress_MPa, (6 * F * (L / 2)) / (b * h ** 2)))
    return refuse('beam theory in the result does not follow from its recorded part, material and load');
  const root = (6 * F * L) / (b * h ** 2), safety_factor = r.material.yield_MPa / root;
  if (!(safety_factor > 1)) return refuse(`the root stress ${root.toFixed(1)} MPa reaches the material's yield ${r.material.yield_MPa} MPa, so linear elastic does not hold (C3)`);
  if (Math.abs(finest.tip_deflection_mm) > SMALL * L) return refuse(`the tip moves ${finest.tip_deflection_mm.toFixed(3)} mm on a ${L} mm beam, beyond small displacements (L/20) (C1)`);
  const s = finest.mid_span_stress_MPa ?? [];
  if (s.length !== 2 || !(Math.min(s[0].value, s[1].value) < 0 && Math.max(s[0].value, s[1].value) > 0))
    return refuse('bending puts one face in tension and the other in compression; the result does not (C9)');
  const solved = mesh.map((m: any) => m.solved === true);
  const deflection_error_pct = 100 * (finest.tip_deflection_mm / a.tip_deflection_mm - 1);
  const stress_error_pct = s.map((x: any) => 100 * (Math.abs(x.value) / a.mid_span_stress_MPa - 1));
  const deflection_change_pct = (100 * Math.abs(finest.tip_deflection_mm - next.tip_deflection_mm)) / Math.abs(finest.tip_deflection_mm);
  const result = { ...r, analytic: { ...a, root_stress_MPa: root, safety_factor, deflection_error_pct, stress_error_pct, within: false }, convergence: { solved, deflection_change_pct } };
  if (deflection_change_pct >= 2) return refuse(`the two finest meshes disagree on the deflection by ${deflection_change_pct.toFixed(2)} %`, result);
  if (!(Math.abs(deflection_error_pct) < 5 && stress_error_pct.every((e: number) => Math.abs(e) < 10)))
    return refuse('the solve does not agree with beam theory within 5 % (deflection) and 10 % (stress)', result);
  result.analytic.within = true;
  return { verified: true as const, result };
}
