// L11 T10, outside the gate: builds the fixed bracket 20 times in a row through the executor on the FreeCAD worker, each
// in a new executor, data folder and worker, against the oracle; then plants each fault once on a built bracket. Every
// planted fault must end failed with a failed record and leave the bracket as built. Exits 0 only when all of that holds.
// Run: FREECAD_PYTHON=<FreeCAD's python.exe> npx tsx scripts/freecad-repeat.ts
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { BRACKET, mm, op, oracleProblems } from '../src/services/cad/bracket';
import { Executor } from '../src/services/cad/executor';

const RUNS = 20;
if (!process.env.FREECAD_PYTHON) {
  console.error("set FREECAD_PYTHON to FreeCAD's bundled python.exe (L11 T1)");
  process.exit(2);
}
process.env.CAD_PYTHON = process.env.FREECAD_PYTHON;
const open = () => {
  const dir = mkdtempSync(join(tmpdir(), 'cad-repeat-'));
  return Executor.open({ dbPath: join(dir, 'cad.db'), dataDir: dir, workerArgs: ['--adapter', 'freecad'], deadlineMs: () => 120000 });
};
const run = (ex: Executor, o: object) => ex.execute(o, { requestId: 'repeat' });

async function build(ex: Executor): Promise<string[]> {
  for (const o of BRACKET) {
    const out = await run(ex, o);
    if (out.status !== 'succeeded') return [`${o.id} ${out.status}: ${out.record?.errorDetails?.message}`];
  }
  return oracleProblems((await ex.inspect('bracket')).verification);
}

let passed = 0;
for (let i = 1; i <= RUNS; i++) {
  const started = Date.now();
  const ex = await open();
  let problems: string[];
  try {
    problems = await build(ex);
  } catch (e) {
    problems = [String(e)];
  } finally {
    ex.close();
  }
  if (!problems.length) passed++;
  console.log(`run ${i}: ${problems.length ? `FAILED ${problems.join('; ')}` : 'passed'} (${((Date.now() - started) / 1000).toFixed(1)} s)`);
}
console.log(`${passed} of ${RUNS} runs passed`);

const ex = await open();
let caught = 0;
let sentFirst = false;
try {
  const built = await build(ex);
  if (built.length) throw new Error(`the bracket for the planted faults did not build: ${built.join('; ')}`);
  const planted: Array<[string, () => Promise<any>]> = [
    // on the base's long bottom edge, which the bracket keeps (its edges 8 and 11 are already filleted), 30 mm on a 6 mm plate
    ['an over-large fillet', () => run(ex, op('f1', 'fillet', { edges: ['b2:edge:4'], radius: mm(30) }))],
    ['a missing sketch', () => run(ex, op('f2', 'extrude', { sketch: 'no-such-sketch', depth: mm(5) }))],
    ['a killed worker', () => {
      // a fillet that would succeed; its operation line is written to the worker first, then the worker dies (council C7)
      const w = (ex as any).worker;
      const request = w.request.bind(w);
      w.request = (msg: any, ...rest: any[]) => {
        const answer = request(msg, ...rest);
        if (msg.kind === 'op') { w.request = request; sentFirst = true; w.proc.kill(); }
        return answer;
      };
      return run(ex, op('f3', 'fillet', { edges: ['b2:edge:4'], radius: mm(1) }));
    }],
  ];
  for (const [name, plant] of planted) {
    const out = await plant();
    const after = oracleProblems((await ex.inspect('bracket')).verification);
    const failed = out.status === 'failed' && out.record?.status === 'failed';
    const killed = name === 'a killed worker';
    if (failed && !after.length && (!killed || sentFirst)) caught++;
    console.log(`planted ${name}: ${out.status}, record ${out.record?.status} (${out.record?.errorDetails?.code}: ${out.record?.errorDetails?.message}); ` +
      `bracket afterwards ${after.length ? `CHANGED ${after.join('; ')}` : 'as built'}${killed ? `; operation sent before the kill: ${sentFirst}` : ''}`);
  }
} finally {
  ex.close();
}
console.log(`${caught} of 3 planted faults failed with a record and left the bracket as built`);
process.exit(passed === RUNS && caught === 3 ? 0 : 1);
