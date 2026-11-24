import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { engineConfig, Executor } from './executor';

let ex: Executor | undefined;
afterEach(() => ex?.close());
const mm = (value: number) => ({ value, unit: 'mm' });
const op = (id: string, type: string, params: object) =>
  ({ id, target: { document: 'plate' }, type, params, preconditions: [], status: 'pending', result: null, verification: null, error: null });

// L12 T4: the FreeCAD worker dies while it holds an operation; the document comes back from its native checkpoint.
it('ends an operation whose FreeCAD worker was killed worker_crashed, and restores the document from its FCStd checkpoint', { timeout: 600000 }, async () => {
  expect(process.env.FREECAD_PYTHON, "set FREECAD_PYTHON to FreeCAD's bundled python.exe (L11 T1); this test fails rather than skips").toBeTruthy();
  const dir = mkdtempSync(join(tmpdir(), 'freecad-crash-'));
  ex = await Executor.open({ dbPath: join(dir, 'cad.db'), dataDir: dir, ...engineConfig({ CAD_ADAPTER: 'freecad', FREECAD_PYTHON: process.env.FREECAD_PYTHON }), deadlineMs: () => 120000 });
  for (const o of [op('p', 'new_part', { name: 'plate' }), op('s', 'sketch_rectangle', { plane: 'top', width: mm(100), height: mm(60) }),
    op('x', 'extrude', { sketch: 's', depth: mm(5) }), op('h', 'hole', { diameter: mm(6), through_all: true, positions: [{ x: mm(20), y: mm(10) }] })])
    expect((await ex.execute(o, { requestId: 'build' })).status).toBe('succeeded');
  const before = await ex.inspect('plate');
  const checkpoint = ex.store.document('plate')!.checkpoint!;
  const native = readFileSync(checkpoint);
  expect(native.subarray(0, 2).toString()).toBe('PK'); // an FCStd file is a zip
  expect(native.includes('Document.xml')).toBe(true);

  // The fillet's operation line reaches the worker, then the worker dies (council C7's way, as in scripts/freecad-repeat.ts).
  const w = (ex as any).worker;
  const request = w.request.bind(w);
  let killed = false;
  w.request = (msg: any, ...rest: any[]) => {
    const answer = request(msg, ...rest);
    if (msg.kind === 'op') { w.request = request; w.proc.kill(); killed = true; }
    return answer;
  };
  const out = await ex.execute(op('f', 'fillet', { edges: ['h:edge:0'], radius: mm(1) }), { requestId: 'crash' });
  expect(killed).toBe(true);
  expect(out.status).toBe('failed');
  expect(out.record.errorDetails.code).toBe('worker_crashed');
  expect(out.record.errorDetails.message).toMatch(/^the worker exited/);
  expect(out.record.validationResult.restore).toMatchObject({ status: 'succeeded', error: null, verification: before.verification });
  expect(ex.store.manifest('crash')!.recoveries).toBe(1);
  expect(ex.store.document('plate')).toMatchObject({ state: 'ok', checkpoint, revision: 4 });

  const after = await ex.inspect('plate');
  expect(after).toEqual(before);
  expect((await ex.view('plate')).view!.tree!.map((t: any) => t.name)).not.toContain('f');
  // The restored document still takes the operation the crash stopped.
  expect((await ex.execute(op('f', 'fillet', { edges: ['h:edge:0'], radius: mm(1) }), { requestId: 'again' })).status).toBe('succeeded');
});
