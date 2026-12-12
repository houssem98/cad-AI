import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { BRACKET, ORACLE_MM3, op, oracleProblems } from './bracket';
import { Executor, type Decision } from './executor';

// L13 T4: deleting a sketch a feature depends on fails, typed, naming every feature that broke as the L11 T7 dependency tree reads
// it, and the document is as it was; a feature nothing depends on is deleted.
const python = process.env.CAD_PYTHON;
afterEach(() => { if (python === undefined) delete process.env.CAD_PYTHON; else process.env.CAD_PYTHON = python; });

it('refuses to delete a sketch the native FreeCAD bracket depends on, names every feature that broke, and restores the document', { timeout: 300_000 }, async () => {
  expect(process.env.FREECAD_PYTHON, "set FREECAD_PYTHON to FreeCAD's bundled python.exe (L11 T1); this test fails rather than skips").toBeTruthy();
  process.env.CAD_PYTHON = process.env.FREECAD_PYTHON;
  const dir = mkdtempSync(join(tmpdir(), 'cad-delete-'));
  // the production deadlines (council C1), and an approval that records what it was asked
  let answer: Decision = 'approved';
  const asked: string[] = [];
  const ex = await Executor.open({ dbPath: join(dir, 'cad.db'), dataDir: dir, workerArgs: ['--adapter', 'freecad'], approve: async (o) => { asked.push(o.id); return answer; } });
  try {
    for (const o of BRACKET) expect((await ex.execute(o, { requestId: 'delete' })).status, o.id).toBe('succeeded');
    const before = (await ex.view('bracket')).view!.tree!;
    // every node the tree reaches from b3 along depends_on, read from the tree itself
    const reached = new Set<string>();
    for (let grew = true; grew;) {
      grew = false;
      for (const n of before) if (!reached.has(n.name) && n.depends_on.some((d: string) => d === 'b3' || reached.has(d))) grew = !!reached.add(n.name);
    }
    const broken = [...reached].sort();
    expect(broken).toEqual(expect.arrayContaining(['b4', 'b5', 'b6']));

    // A deletion is consequential: denied, it does not run and the document stays as it was (council C8).
    answer = 'denied';
    const denied = await ex.execute(op('d0', 'delete_feature', { feature: 'b6' }), { requestId: 'delete' });
    answer = 'approved';
    expect([denied.status, denied.error?.code, asked]).toEqual(['cancelled', 'approval_denied', ['d0']]);
    expect((await ex.view('bracket')).view!.tree).toEqual(before);

    const out = await ex.execute(op('d1', 'delete_feature', { feature: 'b3' }), { requestId: 'delete' });
    console.log(`delete b3: ${out.status} ${JSON.stringify(out.error)}`);
    expect(out.status).toBe('failed');
    expect(out.error?.code).toBe('precondition_failed');
    const details = out.error?.details as { broken: string[]; invalid: string[] };
    expect(details.broken).toEqual(broken);
    // FreeCAD's own verdict: each feature it marked invalid is one the tree named
    expect(details.invalid.length).toBeGreaterThan(0);
    expect(broken).toEqual(expect.arrayContaining(details.invalid));
    expect((await ex.view('bracket')).view!.tree, 'the document is as it was').toEqual(before);
    expect(oracleProblems((await ex.inspect('bracket')).verification)).toEqual([]);

    // The fillet, which nothing builds on, is deleted, and gives back its two corners' material.
    const gone = await ex.execute(op('d2', 'delete_feature', { feature: 'b6' }), { requestId: 'delete' });
    expect(gone.status, JSON.stringify(gone.error)).toBe('succeeded');
    expect((await ex.view('bracket')).view!.tree!.map((n: any) => n.name)).toEqual(before.map((n: any) => n.name).filter((n: string) => n !== 'b6'));
    const v = (await ex.inspect('bracket')).verification;
    const want = ORACLE_MM3 + 2 * (5 ** 2 - (Math.PI * 5 ** 2) / 4) * 6;
    expect(Math.abs(v.volume_mm3 - want) / want, `volume ${v.volume_mm3} of ${want}`).toBeLessThanOrEqual(1e-4);
    // the record names the FreeCAD object it removed (council C10)
    expect(gone.record.cadCommand.native?.type).toBe('PartDesign::Fillet');

    // A deleted feature no longer exists for the executor: refused before approval is asked (council C3).
    const stale = await ex.execute({ ...op('m1', 'modify_dimension', { parameter: 'b6.radius', value: { value: 3, unit: 'mm' } }), preconditions: [{ kind: 'feature_exists', value: 'b6' }] }, { requestId: 'delete' });
    expect([stale.status, stale.error?.message]).toEqual(['failed', 'feature b6 does not exist']);
    expect(asked).not.toContain('m1');

    // A hole goes with the sketch of its centres (council C4), and gives back its four holes.
    expect((await ex.execute(op('d3', 'delete_feature', { feature: 'b5' }), { requestId: 'delete' })).status).toBe('succeeded');
    expect((await ex.view('bracket')).view!.tree!.map((n: any) => n.name)).toEqual(before.map((n: any) => n.name).filter((n: string) => !['b5', 'b5 centres', 'b6'].includes(n)));
    const w = (await ex.inspect('bracket')).verification, holes = want + 4 * Math.PI * 3.3 ** 2 * 6;
    expect(Math.abs(w.volume_mm3 - holes) / holes, `volume ${w.volume_mm3} of ${holes}`).toBeLessThanOrEqual(1e-4);
  } finally {
    ex.close();
  }
});
