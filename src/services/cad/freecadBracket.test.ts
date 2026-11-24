import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { Executor } from './executor';

// L11 T9: the fixed bracket (docs/loops/L11_FREECAD.md, pre-registered 2026-11-23), built by the executor on the FreeCAD
// worker from a fixed operation list with no model and checked against the analytic oracle; reopened from its native
// checkpoint and inspected again; its STEP re-imported and measured by the kernel worker as a second witness.
const ORACLE_MM3 = 80 * 50 * 6 + 6 * 50 * 44 - 4 * Math.PI * 3.3 ** 2 * 6 - 2 * (5 ** 2 - (Math.PI * 5 ** 2) / 4) * 6; // 36314.53
const mm = (value: number) => ({ value, unit: 'mm' });
const op = (id: string, type: string, params: object, document = 'bracket') => ({
  id, target: { document }, type, params, preconditions: [], status: 'pending', result: null, verification: null, error: null,
});
const BRACKET = [
  op('b0', 'new_part', { name: 'bracket' }),
  op('b1', 'sketch_rectangle', { plane: 'top', width: mm(80), height: mm(50), center: { x: mm(40), y: mm(25) } }),
  op('b2', 'extrude', { sketch: 'b1', depth: mm(6) }),
  op('b3', 'sketch_rectangle', { plane: 'top', offset: mm(6), width: mm(6), height: mm(50), center: { x: mm(3), y: mm(25) } }),
  op('b4', 'extrude', { sketch: 'b3', depth: mm(44) }),
  op('b5', 'hole', { diameter: mm(6.6), through_all: true, positions: [[20, 12.5], [20, 37.5], [60, 12.5], [60, 37.5]].map(([x, y]) => ({ x: mm(x), y: mm(y) })) }),
  op('b6', 'fillet', { edges: ['b2:edge:8', 'b2:edge:11'], radius: mm(5) }), // the base's two vertical edges at X = 80
  op('b7', 'assign_material', { material: 'aluminium_6061' }),
];

function meetsOracle(v: any) {
  expect(v.valid).toBe(true);
  expect(Math.abs(v.volume_mm3 - ORACLE_MM3) / ORACLE_MM3).toBeLessThanOrEqual(1e-4);
  const size = (['x', 'y', 'z'] as const).map((a) => v.bbox_mm.max[a] - v.bbox_mm.min[a]);
  size.forEach((s, i) => expect(Math.abs(s - [80, 50, 50][i])).toBeLessThanOrEqual(1e-3));
  expect(v.counts.solids).toBe(1);
}

const python = process.env.CAD_PYTHON;
const restore = () => { if (python === undefined) delete process.env.CAD_PYTHON; else process.env.CAD_PYTHON = python; };
afterEach(restore);

it('builds the fixed bracket in FreeCAD to the oracle, reopens it alike from its FCStd checkpoint, and the kernel confirms its STEP', { timeout: 600000 }, async () => {
  expect(process.env.FREECAD_PYTHON, "set FREECAD_PYTHON to FreeCAD's bundled python.exe (L11 T1); this test fails rather than skips").toBeTruthy();
  const dir = mkdtempSync(join(tmpdir(), 'cad-bracket-'));
  const open = (adapter: string, at = dir) => Executor.open({ dbPath: join(at, 'cad.db'), dataDir: at, workerArgs: ['--adapter', adapter], deadlineMs: () => 120000 });

  process.env.CAD_PYTHON = process.env.FREECAD_PYTHON;
  let ex = await open('freecad');
  let fresh: any, step: { path: string };
  try {
    for (const o of BRACKET) expect((await ex.execute(o, { requestId: 'bracket' })).status, o.id).toBe('succeeded');
    fresh = await ex.inspect('bracket');
    meetsOracle(fresh.verification);
    expect(fresh.result.cylindrical_faces).toBe(6); // four holes and two fillets
    expect(fresh.result.material).toBe('aluminium_6061');
    const out = await ex.execute(op('b8', 'export', { format: 'step' }), { requestId: 'bracket' });
    expect(out.status).toBe('succeeded');
    step = ex.store.artifact(out.record.artifactReferences[0].id)!;
  } finally {
    ex.close();
  }

  ex = await open('freecad'); // a new worker reloads the bracket from its FCStd checkpoint and recomputes it
  let again: any;
  try {
    again = await ex.inspect('bracket');
    meetsOracle(again.verification);
    expect(again.result.features).toEqual(fresh.result.features);
    expect(again.result.edges).toEqual(fresh.result.edges);
    expect(again.verification.volume_mm3).toBeCloseTo(fresh.verification.volume_mm3, 6);
  } finally {
    ex.close();
  }

  restore(); // the kernel worker runs on the usual Python
  const kx = await open('kernel', mkdtempSync(join(tmpdir(), 'cad-bracket-witness-')));
  try {
    const data = readFileSync(step!.path);
    kx.store.addArtifact({ id: 'freecad-step', kind: 'step', path: step!.path, sha256: createHash('sha256').update(data).digest('hex'), bytes: data.length });
    expect((await kx.execute(op('k0', 'import', { artifact: 'freecad-step' }, 'witness'), { requestId: 'witness' })).status).toBe('succeeded');
    const seen = await kx.inspect('witness');
    meetsOracle(seen.verification);
    expect(seen.result.holes).toBe(4);
    expect(seen.result.hole_list.map((h: any) => [h.diameter, h.depth])).toEqual(Array(4).fill([6.6, 6]));
    expect(seen.result.rounds).toEqual([5, 5]);
    console.log(`bracket: FreeCAD ${fresh.verification.volume_mm3.toFixed(3)} mm3, reopened ${again.verification.volume_mm3.toFixed(3)} mm3, ` +
      `kernel on FreeCAD's STEP ${seen.verification.volume_mm3.toFixed(3)} mm3, oracle ${ORACLE_MM3.toFixed(3)} mm3`);
  } finally {
    kx.close();
  }
});
