import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { engineConfig, Executor, type Decision } from '../cad/executor';
import { modelClient, type Complete } from '../model/modelClient';
import { drawing2cad } from './drawing2cad';
import { text2cad } from './text2cad';
import { runToolLoop } from './toolLoop';

// L12 T2: every conversation the gate replays from recordings on the kernel, replayed on the FreeCAD adapter too. The plate
// request is also the one the job, the agent and tasks e2e and the installed smoke test replay; the document name stays out of it.
const DIR = fileURLToPath(new URL('./recordings/', import.meta.url));
const mm = (value: number) => ({ value, unit: 'mm' });
const op = (document: string, id: string, type: string, params: object) =>
  ({ id, target: { document }, type, params, preconditions: [], status: 'pending', result: null, verification: null, error: null });
const PLATE = 'Plate 100 mm by 60 mm by 5 mm.';
// The job test's request (src/services/jobs/text2cadJob.test.ts), which the gate replays to its end on the kernel (council L12 T6 C1).
const HOLE = 'A 40 mm x 40 mm x 5 mm plate with a 6 mm through hole centred 30 mm from the plate centre along X.';
// What a case ends with: a part by its validity, volume and sorted extents (council L12 T6 C7), or the kind and message.
const outcome = (out: any) => out.kind === 'part'
  ? ['part', out.report.inspection.valid, +out.report.inspection.volume_mm3.toFixed(3),
    ['x', 'y', 'z'].map((k) => +(out.report.inspection.bbox_mm.max[k] - out.report.inspection.bbox_mm.min[k]).toFixed(3)).sort((a, b) => a - b)]
  : [out.kind, out.message ?? out.question];
const DRAWN = [op('src', 'p', 'new_part', { name: 'plate' }), op('src', 's', 'sketch_rectangle', { plane: 'top', width: mm(120), height: mm(80) }),
  op('src', 'x', 'extrude', { sketch: 's', depth: mm(10) }),
  op('src', 'h', 'hole', { diameter: mm(6), through_all: true, positions: [[-50, -30], [50, -30], [50, 30], [-50, 30]].map(([x, y]) => ({ x: mm(x), y: mm(y) })) })];

const open: Executor[] = [];
afterEach(() => { while (open.length) open.pop()!.close(); });
async function executor(adapter: 'kernel' | 'freecad', approve?: () => Promise<Decision>) {
  const dir = mkdtempSync(join(tmpdir(), `replay-${adapter}-`));
  const ex = await Executor.open({ dbPath: join(dir, 'cad.db'), dataDir: dir, ...engineConfig({ ...process.env, CAD_ADAPTER: adapter }),
    deadlineMs: () => 120000, approve });
  open.push(ex);
  return ex;
}
function counted() {
  const tally = { replayed: 0, missed: [] as string[] };
  const model = modelClient({ mode: 'replay', recordings: DIR, spendFile: join(mkdtempSync(join(tmpdir(), 'replay-spend-')), 'spend.json'), capUsd: 3 });
  const complete: Complete = async (r) => {
    try { const out = await model(r); tally.replayed++; return out; } catch (e) { tally.missed.push((e as Error).message); throw e; }
  };
  return { tally, complete };
}

const CASES: Record<string, (adapter: 'kernel' | 'freecad', complete: Complete) => Promise<unknown>> = {
  'the plate request': async (adapter, complete) => {
    const out = await text2cad(PLATE, { executor: await executor(adapter), document: 'plate', requestId: 'r', complete });
    return outcome(out);
  },
  'the hole request of the job test': async (adapter, complete) =>
    outcome(await text2cad(HOLE, { executor: await executor(adapter), document: 'part', requestId: 'r', complete })),
  'a sketch the schema refuses': async (adapter, complete) => {
    const res = await runToolLoop('Call new_part, then call sketch_rectangle on the top plane with width 0 mm and height 50 mm.',
      { complete, executor: await executor(adapter), document: 'plate', requestId: 'r1' });
    return res.steps.map((s) => [s.call.name, s.outcome.status, s.outcome.error?.code ?? null]);
  },
  'a change the human approves': async (adapter, complete) => {
    const ex = await executor(adapter, async () => 'approved');
    for (const o of [op('plate', 'p', 'new_part', { name: 'plate' }), op('plate', 's', 'sketch_rectangle', { plane: 'top', width: mm(100), height: mm(60) }),
      op('plate', 'x', 'extrude', { sketch: 's', depth: mm(10) })]) expect((await ex.execute(o, { requestId: 'setup' })).status).toBe('succeeded');
    const res = await runToolLoop('The plate is feature x, extruded 10 mm. Make it 8 mm thick by calling modify_dimension with parameter "x.depth".',
      { complete, executor: ex, document: 'plate', requestId: 'r2' });
    return res.steps.map((s) => [s.call.name, s.outcome.status, s.outcome.inspection?.bbox_mm.max.z ?? null]);
  },
  'the e2e drawing': async (adapter, complete) => {
    const source = await executor('kernel'); // the kernel draws the plate, as the e2e setup does; the adapter under test reads and builds it
    for (const o of DRAWN) expect((await source.execute(o, { requestId: 'setup' })).status).toBe('succeeded');
    const drawn = await source.drawing('src');
    expect(drawn.status).toBe('succeeded');
    const out = await drawing2cad(drawn.files!.dxf, { executor: await executor(adapter), document: 'e2e-drawn', requestId: 'r', complete });
    return outcome(out);
  },
};

describe('recorded conversations replay alike on the kernel and on FreeCAD (L12 T2)', { timeout: 600000 }, () => {
  it.each(Object.keys(CASES))('%s', async (name) => {
    expect(process.env.FREECAD_PYTHON, "set FREECAD_PYTHON to FreeCAD's bundled python.exe (L11 T1); this test fails rather than skips").toBeTruthy();
    const runs: Record<string, { tally: { replayed: number; missed: string[] }; outcome: unknown }> = {};
    for (const adapter of ['kernel', 'freecad'] as const) {
      const { tally, complete } = counted();
      const outcome = await CASES[name](adapter, complete).catch((e) => ['threw', String(e)]);
      runs[adapter] = { tally, outcome };
    }
    console.log(`replays, ${name}: kernel ${runs.kernel.tally.replayed}, freecad ${runs.freecad.tally.replayed}`);
    expect(runs.kernel.tally.missed, 'the kernel replays its own recordings').toEqual([]);
    expect(runs.kernel.tally.replayed).toBeGreaterThan(0);
    expect(runs.freecad).toEqual(runs.kernel);
  });
});
