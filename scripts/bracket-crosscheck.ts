// L13 T1 cross-check, outside the gate (committed in L13 T5, council C7): builds each registered case's bracket from scratch on
// the kernel, with its one changed length, and compares the measurement with the case's analytic volume and box.
// Exits 0 only when all 30 pass. Run: npx tsx scripts/bracket-crosscheck.ts
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { BRACKET, mm } from '../src/services/cad/bracket';
import { Executor } from '../src/services/cad/executor';

const { cases } = JSON.parse(readFileSync(new URL('../src/services/cad/bracketCases.json', import.meta.url), 'utf8'));
const dir = mkdtempSync(join(tmpdir(), 'bracket-crosscheck-'));
const ex = await Executor.open({ dbPath: join(dir, 'cad.db'), dataDir: dir, workerArgs: ['--adapter', 'kernel'], approve: async () => 'approved' });
let bad = 0, worst = 0;
for (const c of cases) {
  const [opId, name] = c.parameter.split('.');
  let built = true;
  for (const o of BRACKET) {
    const params = o.id === opId ? { ...o.params, [name]: mm(c.value_mm) } : o.params;
    const out = await ex.execute({ ...o, params, target: { document: c.id } }, { requestId: 'crosscheck' });
    if (out.status !== 'succeeded') { console.log(`BUILD ${c.id} ${o.id}: ${JSON.stringify(out.error)}`); built = false; break; }
  }
  if (!built) { bad++; continue; }
  const v = (await ex.inspect(c.id)).verification;
  const rel = Math.abs(v.volume_mm3 - c.volume_mm3) / c.volume_mm3;
  const box = Math.max(...(['min', 'max'] as const).flatMap((e) => (['x', 'y', 'z'] as const).map((k) => Math.abs(v.bbox_mm[e][k] - c.bbox_mm[e][k]))));
  const ok = v.valid && v.counts.solids === 1 && rel <= 1e-4 && box <= 1e-3;
  worst = Math.max(worst, rel);
  if (!ok) bad++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${c.id}: measured ${v.volume_mm3.toFixed(4)} analytic ${c.volume_mm3.toFixed(4)} rel ${rel.toExponential(1)} box ${box.toExponential(1)} solids ${v.counts.solids}`);
}
ex.close();
console.log(`cross-check: ${cases.length - bad} of ${cases.length}, worst rel ${worst.toExponential(1)}`);
process.exit(bad ? 1 : 0);
