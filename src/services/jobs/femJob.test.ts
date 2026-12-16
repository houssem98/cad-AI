import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { Executor } from '../cad/executor';
import { femVerdict } from './handlers';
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
const CASE = { material: { name: 'steel', E_MPa: E, nu }, fixed: 'x-min', force: { side: 'x-max', N: F, direction: '-z' }, mesh_mm: [4, 2.5, 1.5] };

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
  });

  it('reports no FEM result that disagrees with beam theory, whose two finest meshes disagree, or that lacks a recorded input', () => {
    const row = (size_mm: number, d: number, s: number) => ({ size_mm, solved: true, tip_deflection_mm: d, mid_span_stress_MPa: [{ side: 'z-min', value: -s }, { side: 'z-max', value: s }] });
    const r = { units: {}, material: {}, constraints: [], loads: [], solver: {}, assumptions: [], artifact: {}, analytic: { tip_deflection_mm: 1, mid_span_stress_MPa: 30 }, mesh: [row(4, 1, 30), row(2, 1, 30)] };
    expect(femVerdict(r).verified).toBe(true);
    expect(femVerdict({ ...r, mesh: [row(4, 1.06, 30), row(2, 1.06, 30)] }).verified).toBe(false); // deflection 6 % off
    expect(femVerdict({ ...r, mesh: [row(4, 1, 33.5), row(2, 1, 33.5)] }).verified).toBe(false); // stress 11.7 % off
    expect(femVerdict({ ...r, mesh: [row(4, 0.97, 30), row(2, 1, 30)] }).verified).toBe(false); // the two finest 3 % apart
    expect(femVerdict({ ...r, mesh: [row(4, 1, 30), { ...row(2, 1, 30), solved: false }] }).verified).toBe(false);
    expect(femVerdict({ ...r, material: undefined }).error?.message).toContain('material');
  });
});
