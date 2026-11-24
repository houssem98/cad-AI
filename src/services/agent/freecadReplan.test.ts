import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { engineConfig, Executor } from '../cad/executor';
import type { Complete } from '../model/modelClient';
import { text2cad } from './text2cad';
import { MAX_REPLANS } from './toolLoop';

let ex: Executor | undefined;
afterEach(() => ex?.close());
const mm = (value: number) => ({ value, unit: 'mm' });
const op = (document: string, id: string, type: string, params: object) =>
  ({ id, target: { document }, type, params, preconditions: [], status: 'pending', result: null, verification: null, error: null });
const fillet = (radius: number) => ['fillet', { id: 'f', params: { edges: ['x:edge:0'], radius: mm(radius) } }] as const;
const PLATE = [['new_part', { id: 'p', params: { name: 'plate' } }], ['sketch_rectangle', { id: 's', params: { plane: 'top', width: mm(100), height: mm(60) } }],
  ['extrude', { id: 'x', params: { sketch: 's', depth: mm(5) } }]] as const;
const REFUSED = /invalid: BRep_API: command not done$/;
const usage = { prompt_tokens: 0, completion_tokens: 0 };
const spec = JSON.stringify({ part: 'plate', missing: [], assumptions: [], envelope: { values: [100, 60, 5], unit: 'mm' },
  dimensions: [{ name: 'length', value: 100, unit: 'mm' }, { name: 'width', value: 60, unit: 'mm' }, { name: 'thickness', value: 5, unit: 'mm' }] });

async function open() {
  expect(process.env.FREECAD_PYTHON, "set FREECAD_PYTHON to FreeCAD's bundled python.exe (L11 T1); this test fails rather than skips").toBeTruthy();
  const dir = mkdtempSync(join(tmpdir(), 'freecad-replan-'));
  ex = await Executor.open({ dbPath: join(dir, 'cad.db'), dataDir: dir, ...engineConfig({ CAD_ADAPTER: 'freecad', FREECAD_PYTHON: process.env.FREECAD_PYTHON }), deadlineMs: () => 120000 });
  return ex;
}
// A scripted model, not a recording: each turn calls the next tool; a retry goes out only once FreeCAD's reason for the refusal
// before it reached the model in the tool result (council L12 T6 C3), else the model stops.
function scripted(turns: readonly (readonly [string, object])[]): Complete {
  let n = 0;
  return async (r) => {
    if (r.json) return { text: spec, toolCalls: [], usage };
    const told = String((r.messages.at(-1) as { content?: unknown } | undefined)?.content).includes('BRep_API: command not done');
    if (n > PLATE.length && !told || n >= turns.length) return { text: 'Done.', toolCalls: [], usage };
    return { text: '', toolCalls: [{ id: `t${n}`, name: turns[n][0], arguments: JSON.stringify(turns[n++][1]) }], usage };
  };
}

// L12 T3: the first plan carries a fillet FreeCAD cannot build, 80 mm on a 100 by 60 by 5 mm plate; the model then retries the
// same feature, smaller, as a model does after a failure.
it('records the fillet FreeCAD refused with FreeCAD\'s error, replans within the limit, and leaves no duplicate feature', { timeout: 600000 }, async () => {
  const ex = await open();
  const out = await text2cad('Plate 100 mm by 60 mm by 5 mm with one rounded edge.', { executor: ex, document: 'plate', requestId: 'r', complete: scripted([...PLATE, fillet(80), fillet(2)]) });
  expect(out.kind, JSON.stringify(out)).toBe('part');
  if (out.kind !== 'part') return;
  const fillets = out.report.operations.filter((o) => o.type === 'fillet');
  expect(fillets.map((o) => o.status), JSON.stringify(out.report.operations)).toEqual(['failed', 'succeeded']);
  const failures = out.report.operations.filter((o) => o.status !== 'succeeded').length;
  expect(failures).toBe(1);
  expect(failures).toBeLessThanOrEqual(MAX_REPLANS);
  // The 80 mm fillet asked for was never built, only a 2 mm one, so the part is reported incomplete, not plainly built (I12).
  expect(out.report.unresolved.map((u) => [u.type, u.error])).toEqual([['fillet', expect.stringMatching(REFUSED)]]);
  expect(out.report.text).toMatch(/Incomplete: 1 requested operation failed and was not redone: fillet: /);
  // FreeCAD measured the part, and the report says so rather than "the kernel" (council L12 T6 C6).
  expect(out.report.text).toMatch(/^plate: \d+ operations recorded; FreeCAD \d+\.\d+\.\d+ measures one valid solid, /);

  const failed = ex.store.manifest('r')!.operations.find((o) => o.type === 'fillet' && o.status === 'failed')!;
  const record = ex.store.record(failed.operation)!;
  expect(record.errorDetails).toMatchObject({ code: 'kernel_error', message: expect.stringMatching(REFUSED) });
  expect(record.executionResult.engine.adapter).toBe('freecad');

  // The same features built with no failure on the way: the trees must match, one fillet and nothing left of the refused one.
  for (const o of [op('clean', 'p', 'new_part', { name: 'plate' }), op('clean', 's', 'sketch_rectangle', { plane: 'top', width: mm(100), height: mm(60) }),
    op('clean', 'x', 'extrude', { sketch: 's', depth: mm(5) }), op('clean', 'f', 'fillet', { edges: ['x:edge:0'], radius: mm(2) })])
    expect((await ex.execute(o, { requestId: 'clean' })).status).toBe('succeeded');
  const [built, clean] = [(await ex.view('plate')).view!, (await ex.view('clean')).view!];
  expect(built.tree!.filter((t: any) => t.type === 'PartDesign::Fillet').map((t: any) => t.name)).toEqual(['f']);
  expect(built.tree).toEqual(clean.tree);
  expect(built.inspection!.volume_mm3).toBeCloseTo(clean.inspection!.volume_mm3, 6);
});

// Council L12 T6 C3: the replan limit bites on FreeCAD. A model that keeps sending the fillet FreeCAD refuses is stopped once its
// failures pass MAX_REPLANS, and the request ends failed with FreeCAD's reason, never as a part.
it('ends the request failed when FreeCAD refuses the fillet more often than the replan limit allows', { timeout: 600000 }, async () => {
  const ex = await open();
  const tries = Array.from({ length: MAX_REPLANS + 2 }, () => fillet(80));
  const out = await text2cad('Plate 100 mm by 60 mm by 5 mm with one rounded edge.', { executor: ex, document: 'plate', requestId: 'r', complete: scripted([...PLATE, ...tries]) });
  expect(out.kind, JSON.stringify(out)).toBe('failed');
  if (out.kind !== 'failed') return;
  expect(out.report.operations.map((o) => o.status)).toEqual([...PLATE.map(() => 'succeeded'), ...Array(MAX_REPLANS + 1).fill('failed')]);
  expect(out.message).toMatch(new RegExp(`^Failed after ${MAX_REPLANS + 1} failures; the last failed record: fillet: .*invalid: BRep_API: command not done\\.$`));
  expect((await ex.view('plate')).view!.tree!.filter((t: any) => t.type === 'PartDesign::Fillet')).toEqual([]);
});
