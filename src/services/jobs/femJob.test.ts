import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { Executor } from '../cad/executor';
import { FEM_TIMEOUT_MS, femVerdict, maxMs } from './femVerdict';
import { JobEngine } from './jobEngine';

const HANDLERS = fileURLToPath(new URL('./handlers.ts', import.meta.url));
let engine: JobEngine;
afterEach(() => engine?.close(true));

const mm = (value: number) => ({ value, unit: 'mm' });
const op = (id: string, type: string, params: object) =>
  ({ id, target: { document: 'beam' }, type, params, preconditions: [], status: 'pending', result: null, verification: null, error: null });

async function finished(id: string, ms = 300_000) {
  const end = Date.now() + ms;
  for (;;) {
    const j = engine.get(id)!;
    if (['COMPLETED', 'FAILED', 'CANCELLED'].includes(j.state)) return j;
    if (Date.now() > end) throw new Error(`job still ${j.state}`);
    await new Promise((r) => setTimeout(r, 500));
  }
}

// L16 T2: the case L16 T1 wrote before any solve. The test computes beam theory itself, so the job's own comparison is checked too.
const L = 100, b = 10, h = 10, F = 100, E = 210000, nu = 0.3;
const deflection = (F * L ** 3) / (3 * E * ((b * h ** 3) / 12)), stress = (6 * F * (L / 2)) / (b * h ** 2);
const CASE = { material: { name: 'steel', E_MPa: E, nu, yield_MPa: 250 }, fixed: 'x-min', force: { side: 'x-max', N: F, direction: '-z' }, mesh_mm: [4, 2.5, 1.5] };

describe('fem job through the engine', { timeout: 600_000 }, () => {
  it('solves the cantilever at three mesh sizes within the deciding rule, with every input of the result recorded; refuses what it cannot check', async () => {
    expect(process.env.FREECAD_PYTHON, "set FREECAD_PYTHON to FreeCAD's bundled python.exe (L11 T1); this test fails rather than skips").toBeTruthy();
    const dir = mkdtempSync(join(tmpdir(), 'job-fem-'));
    const ex = await Executor.open({ dbPath: join(dir, 'beam.db'), dataDir: dir, workerArgs: ['--adapter', 'kernel'] });
    let step: string;
    try { // 100 mm along x, 10 by 10 section
      for (const o of [op('p', 'new_part', { name: 'beam' }), op('s', 'sketch_rectangle', { plane: 'top', width: mm(L), height: mm(b) }),
        op('x', 'extrude', { sketch: 's', depth: mm(h) })]) expect((await ex.execute(o, { requestId: 'fem' })).status).toBe('succeeded');
      const out = await ex.execute(op('e', 'export', { format: 'step' }), { requestId: 'fem' });
      step = ex.store.artifact(out.record.artifactReferences[0].id)!.path;
    } finally {
      ex.close();
    }
    engine = JobEngine.open({ dbPath: join(dir, 'jobs.db'), handlers: HANDLERS, types: ['fem'] });

    const ok = await finished(engine.submit('fem', { step, ...CASE }).id);
    expect(ok.state, JSON.stringify(ok.error)).toBe('COMPLETED');
    const r = ok.result;
    // the deciding rule, from the job's measurements and this test's own beam theory
    const finest = r.mesh.at(-1), next = r.mesh.at(-2);
    expect(r.mesh.map((m: any) => m.size_mm)).toEqual([4, 2.5, 1.5]);
    expect(Math.abs(finest.tip_deflection_mm / deflection - 1)).toBeLessThan(0.05);
    for (const s of finest.mid_span_stress_MPa) expect(Math.abs(Math.abs(s.value) / stress - 1)).toBeLessThan(0.1);
    expect(Math.abs(finest.tip_deflection_mm - next.tip_deflection_mm) / finest.tip_deflection_mm).toBeLessThan(0.02);
    // bending: the bottom face (z-min) in compression, the top in tension, under a load in -z (L16 T4 C9)
    expect(finest.mid_span_stress_MPa.map((s: any) => s.side)).toEqual(['z-min', 'z-max']);
    expect(finest.mid_span_stress_MPa[0].value).toBeLessThan(0);
    expect(finest.mid_span_stress_MPa[1].value).toBeGreaterThan(0);
    // the part the job solved, by its file's sha256, box and volume (C7); the root stress against yield (C3); the binaries that ran (C8)
    expect(r.part).toMatchObject({ path: step, sha256: createHash('sha256').update(readFileSync(step)).digest('hex'), volume_mm3: expect.closeTo(L * b * h, 6) });
    expect(r.part.bbox_mm.max.map((x: number, i: number) => x - r.part.bbox_mm.min[i])).toEqual([expect.closeTo(L, 6), expect.closeTo(b, 6), expect.closeTo(h, 6)]);
    expect(r.analytic.safety_factor).toBeCloseTo(250 / ((6 * F * L) / (b * h ** 2)), 6);
    expect(r.solver).toMatchObject({ ccx_binary: expect.stringMatching(/ccx/i), gmsh_binary: expect.stringMatching(/gmsh/i) });
    // the job's own comparison agrees, and its record holds every input the roadmap names
    expect(r.analytic).toMatchObject({ tip_deflection_mm: expect.closeTo(deflection, 6), mid_span_stress_MPa: expect.closeTo(stress, 6), within: true });
    expect(r.units).toEqual({ length: 'mm', force: 'N', stress: 'MPa' });
    expect(r.material).toEqual(CASE.material);
    expect(r.constraints).toEqual([{ type: 'fixed', side: 'x-min', faces: expect.any(Array) }]);
    expect(r.loads).toEqual([{ type: 'force', side: 'x-max', N: F, direction: '-z', faces: expect.any(Array) }]);
    for (const m of r.mesh) expect(m).toMatchObject({ nodes: expect.any(Number), tetra: expect.any(Number), order: 2, quality: { min: expect.any(Number), mean: expect.any(Number) } });
    expect(r.solver).toMatchObject({ name: 'CalculiX', version: expect.stringMatching(/^\d+\.\d+/), mesher: expect.stringMatching(/^Gmsh \d+\.\d+/), cad: expect.stringMatching(/^FreeCAD \d+\.\d+/) });
    expect(r.convergence).toMatchObject({ solved: [true, true, true], deflection_change_pct: expect.any(Number) });
    expect(r.assumptions.length).toBeGreaterThan(0);
    expect(createHash('sha256').update(readFileSync(r.artifact.path)).digest('hex')).toBe(r.artifact.sha256);

    // A load along the beam has no beam-theory check here, so nothing is solved or reported.
    const axial = await finished(engine.submit('fem', { step, ...CASE, force: { ...CASE.force, direction: '+x' } }).id);
    expect(axial.state).toBe('FAILED');
    expect(axial.error).toMatchObject({ code: 'unsupported' });
    expect(axial.result?.mesh).toBeUndefined();
    // A material without its modulus is refused before any solve.
    const bad = await finished(engine.submit('fem', { step, ...CASE, material: { name: 'steel', nu } }).id);
    expect(bad.state).toBe('FAILED');
    expect(bad.error).toMatchObject({ code: 'validation_failed' });
    // L16 T4 C1: steel's modulus given in GPa solves and agrees with beam theory on the same inputs, but its tip moves 190 mm on a 100 mm beam
    const gpa = await finished(engine.submit('fem', { step, ...CASE, material: { ...CASE.material, E_MPa: 210 }, mesh_mm: [6, 4, 3] }).id);
    expect(gpa.state).toBe('FAILED');
    expect(gpa.error?.message).toContain('small displacements');
    // C3: a load that takes the root past yield is refused before any solve, as is a material with no yield
    const yielded = await finished(engine.submit('fem', { step, ...CASE, force: { ...CASE.force, N: 500 } }).id);
    expect(yielded.error).toMatchObject({ code: 'unsupported', message: expect.stringContaining('yield') });
    const noYield = await finished(engine.submit('fem', { step, ...CASE, material: { name: 'steel', E_MPa: E, nu } }).id);
    expect(noYield.error).toMatchObject({ code: 'validation_failed', message: expect.stringContaining('yield_MPa') });
    // C2: the deciding rule's three meshes, each refined from the last
    for (const mesh_mm of [[4, 2.5], [4, 3.5, 3]]) expect((await finished(engine.submit('fem', { step, ...CASE, mesh_mm }).id)).error).toMatchObject({ code: 'validation_failed' });
  });

  it('reports no FEM result outside the deciding rule, beyond small displacements or yield, or whose record does not hold together (L16 T4)', () => {
    const row = (size_mm: number, nodes: number, d: number, s = 30, q = 0.39) => ({ size_mm, nodes, tetra: nodes / 2, order: 2, quality: { min: q, mean: 0.78 },
      solved: true, tip_deflection_mm: d, mid_span_stress_MPa: [{ side: 'z-min', value: -s }, { side: 'z-max', value: s }] });
    const r: any = { part: { path: 'beam.step', sha256: 'a', bbox_mm: { min: [0, 0, 0], max: [L, b, h] }, volume_mm3: L * b * h },
      units: { length: 'mm', force: 'N', stress: 'MPa' }, material: { name: 'steel', E_MPa: E, nu, yield_MPa: 250 },
      constraints: [{ type: 'fixed', side: 'x-min', faces: ['Face1'] }], loads: [{ type: 'force', side: 'x-max', N: F, direction: '-z', faces: ['Face2'] }],
      solver: { name: 'CalculiX', version: '2.22', mesher: 'Gmsh 4.15.0', cad: 'FreeCAD 1.1.4', ccx_binary: 'ccx.exe', gmsh_binary: 'gmsh.exe' },
      assumptions: ['linear'], artifact: { kind: 'frd', path: 'x.frd', sha256: 'a', bytes: 1 },
      analytic: { case: 'cantilever', L_mm: L, b_mm: b, h_mm: h, I_mm4: (b * h ** 3) / 12, tip_deflection_mm: deflection, mid_span_stress_MPa: stress, formulas: [] },
      mesh: [row(4, 2356, 0.1903), row(2.5, 6581, 0.1904), row(1.5, 25651, 0.1905)] };
    expect(femVerdict(r)).toMatchObject({ verified: true, result: { analytic: { within: true, safety_factor: expect.closeTo(250 / 60, 6) } } });
    const rows = (f: (m: any, i: number) => any) => ({ ...r, mesh: r.mesh.map(f) });
    const gpa = { ...r, material: { ...r.material, E_MPa: 210 }, analytic: { ...r.analytic, tip_deflection_mm: deflection * 1000 } };
    const refused: [string, any, string][] = [
      ['deflection 6 % off', rows((m) => ({ ...m, tip_deflection_mm: m.tip_deflection_mm * 1.06 })), 'beam theory'],
      ['stress 11.7 % off', rows((m) => row(m.size_mm, m.nodes, m.tip_deflection_mm, 33.5)), 'beam theory'],
      ['the two finest 3 % apart', rows((m, i) => ({ ...m, tip_deflection_mm: i === 1 ? 0.185 : m.tip_deflection_mm })), 'two finest meshes'],
      ['two meshes (C2)', { ...r, mesh: r.mesh.slice(1) }, 'three meshes'],
      ['meshes barely refined (C2)', rows((m, i) => ({ ...m, size_mm: [4, 3.5, 3][i] })), 'refined'],
      ['the two finest the same mesh (C2)', rows((m, i) => ({ ...m, nodes: i ? 6581 : m.nodes })), 'same mesh'],
      ['a tetrahedron near flat (C5)', rows((m, i) => (i === 2 ? row(1.5, 25651, 0.1905, 30, 0.05) : m)), 'quality'],
      ['no solver version (C5)', { ...r, solver: { ...r.solver, version: null } }, 'version'],
      ['no mesher version (C5)', { ...r, solver: { ...r.solver, mesher: 'Gmsh None' } }, 'version'],
      ['no constraint (C5)', { ...r, constraints: [] }, 'constraint'],
      ['no load (C5)', { ...r, loads: [] }, 'load'],
      ['beam theory not from the recorded material (C5)', { ...r, material: { ...r.material, E_MPa: 1 } }, 'does not follow'],
      ['190 mm on a 100 mm beam (C1)', { ...gpa, mesh: gpa.mesh.map((m: any) => ({ ...m, tip_deflection_mm: m.tip_deflection_mm * 1000 })) }, 'small displacements'],
      ['the root past yield (C3)', { ...r, material: { ...r.material, yield_MPa: 50 } }, 'yield'],
      ['both faces in tension (C9)', rows((m) => ({ ...m, mid_span_stress_MPa: m.mid_span_stress_MPa.map((s: any) => ({ ...s, value: 30 })) })), 'tension'],
      ['a stress missing (C9)', rows((m) => ({ ...m, mid_span_stress_MPa: m.mid_span_stress_MPa.slice(1) })), 'tension'],
    ];
    for (const [what, x, says] of refused) {
      const v = femVerdict(x);
      expect(v.verified, what).toBe(false);
      expect(v.error?.message, what).toContain(says);
    }
    // an unsolved mesh is named, and the solved rows are kept (C6); a record with a field missing keeps nothing
    const unsolved = femVerdict(rows((m, i) => (i === 2 ? { size_mm: 1.5, solved: false, error: 'CalculiX exited 1' } : m)));
    expect(unsolved.error?.message).toContain('1.5 mm mesh did not solve: CalculiX exited 1');
    expect(unsolved.result?.mesh).toHaveLength(3);
    expect(femVerdict({ ...r, part: undefined })).toMatchObject({ verified: false, result: null, error: { message: expect.stringContaining('part') } });
    expect(femVerdict({ ...r, material: undefined }).error?.message).toContain('material');
    // the watchdog outlasts the solver's own time limit, so a slow solve ends with its own reason (C11)
    expect(maxMs.fem).toBeGreaterThan(FEM_TIMEOUT_MS);
    expect(readFileSync(fileURLToPath(new URL('../../../server.ts', import.meta.url)), 'utf8')).toMatch(/JobEngine\.open\(\{[^}]*\bmaxMs \}\)/);
  });
});
