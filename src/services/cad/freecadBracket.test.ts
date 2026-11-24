import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { BRACKET, ORACLE_MM3, op } from './bracket';
import { Executor } from './executor';

// L11 T9: the fixed bracket (docs/loops/L11_FREECAD.md, pre-registered 2026-11-23), built by the executor on the FreeCAD
// worker from a fixed operation list with no model and checked against the analytic oracle; reopened from its native
// checkpoint and inspected again; its STEP re-imported and measured by the kernel worker as a second witness.
function meetsOracle(v: any) {
  expect(v.valid).toBe(true);
  expect(Math.abs(v.volume_mm3 - ORACLE_MM3) / ORACLE_MM3).toBeLessThanOrEqual(1e-4);
  const size = (['x', 'y', 'z'] as const).map((a) => v.bbox_mm.max[a] - v.bbox_mm.min[a]);
  size.forEach((s, i) => expect(Math.abs(s - [80, 50, 50][i])).toBeLessThanOrEqual(1e-3));
  (['x', 'y', 'z'] as const).forEach((a) => expect(Math.abs(v.bbox_mm.min[a]), `${a} min`).toBeLessThanOrEqual(1e-3)); // the corner at the origin (council C5)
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
    const built: Record<string, any> = {};
    for (const o of BRACKET) {
      built[o.id] = await ex.execute(o, { requestId: 'bracket' });
      expect(built[o.id].status, o.id).toBe('succeeded');
    }
    // The record's command carries FreeCAD's own fillet, read back from the document, with the edges it resolved (council C3).
    const fillet = built.b6.record.cadCommand;
    expect(fillet.call).toBe('create_feature');
    expect([fillet.native.type, fillet.native.Radius, fillet.native.Base[0]]).toEqual(['PartDesign::Fillet', 5, 'Hole']);
    expect(fillet.native.Base[1]).toHaveLength(2);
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
    const at = (c: number) => Math.round(c * 1000) / 1000;
    expect(seen.result.hole_list.map((h: any) => [at(h.point[0]), at(h.point[1])]).sort()) // where the fixed bracket puts them (council C5)
      .toEqual([[20, 12.5], [20, 37.5], [60, 12.5], [60, 37.5]]);
    expect(seen.result.rounds).toEqual([5, 5]);
    console.log(`bracket: FreeCAD ${fresh.verification.volume_mm3.toFixed(3)} mm3, reopened ${again.verification.volume_mm3.toFixed(3)} mm3, ` +
      `kernel on FreeCAD's STEP ${seen.verification.volume_mm3.toFixed(3)} mm3, oracle ${ORACLE_MM3.toFixed(3)} mm3`);
  } finally {
    kx.close();
  }
});
