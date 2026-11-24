import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { Executor } from './executor';

// L11 T7: the executor's document view carries FreeCAD's own feature tree, read from the document's objects.
const mm = (value: number) => ({ value, unit: 'mm' });
const op = (id: string, type: string, params: object) => ({
  id, target: { document: 'bracket' }, type, params, preconditions: [], status: 'pending', result: null, verification: null, error: null,
});
const python = process.env.CAD_PYTHON;
afterEach(() => { if (python === undefined) delete process.env.CAD_PYTHON; else process.env.CAD_PYTHON = python; });

it('views a FreeCAD document with its native feature tree and dependency edges', { timeout: 120000 }, async () => {
  expect(process.env.FREECAD_PYTHON, "set FREECAD_PYTHON to FreeCAD's bundled python.exe (L11 T1); this test fails rather than skips").toBeTruthy();
  process.env.CAD_PYTHON = process.env.FREECAD_PYTHON;
  const dir = mkdtempSync(join(tmpdir(), 'cad-tree-'));
  const ex = await Executor.open({ dbPath: join(dir, 'cad.db'), dataDir: dir, workerArgs: ['--adapter', 'freecad'], deadlineMs: () => 60000 });
  try {
    const ops = [op('b0', 'new_part', { name: 'bracket' }),
      op('b1', 'sketch_rectangle', { plane: 'top', width: mm(80), height: mm(50), center: { x: mm(40), y: mm(25) } }),
      op('b2', 'extrude', { sketch: 'b1', depth: mm(6) }),
      op('b3', 'sketch_rectangle', { plane: 'top', offset: mm(6), width: mm(6), height: mm(50), center: { x: mm(3), y: mm(25) } }),
      op('b4', 'extrude', { sketch: 'b3', depth: mm(44) })];
    for (const o of ops) expect((await ex.execute(o, { requestId: 'r1' })).status).toBe('succeeded');
    const out = await ex.view('bracket');
    expect(out.status).toBe('succeeded');
    expect(out.view!.tree).toEqual([
      { name: 'b1', type: 'Sketcher::SketchObject', depends_on: [], constraints: 12, dof: 0 },
      { name: 'b2', type: 'PartDesign::Pad', depends_on: ['b1'] },
      { name: 'b3', type: 'Sketcher::SketchObject', depends_on: [], constraints: 12, dof: 0 },
      { name: 'b4', type: 'PartDesign::Pad', depends_on: ['b2', 'b3'] },
    ]);
  } finally {
    ex.close();
  }
});
