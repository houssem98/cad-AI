import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { BRACKET, mm, op, oracleProblems } from './bracket';
import { Executor } from './executor';

// L13 T2: the 30 cases registered in T1, read unmodified, each a modify_dimension on the native FreeCAD bracket, then set back.
const { cases } = JSON.parse(readFileSync(new URL('./bracketCases.json', import.meta.url), 'utf8'));
const DEFAULTS: Record<string, number> = Object.fromEntries(BRACKET.flatMap((o) =>
  Object.entries(o.params).filter(([, v]: [string, any]) => typeof v?.value === 'number').map(([k, v]: [string, any]) => [`${o.id}.${k}`, v.value])));

function caseProblems(v: any, c: any): string[] {
  if (!v) return ['no measurement'];
  const out: string[] = [];
  if (!v.valid) out.push('not a valid solid');
  if (v.counts.solids !== c.solids) out.push(`${v.counts.solids} solids`);
  const rel = Math.abs(v.volume_mm3 - c.volume_mm3) / c.volume_mm3;
  if (!(rel <= 1e-4)) out.push(`volume ${v.volume_mm3} mm3 is ${rel.toExponential(2)} from ${c.volume_mm3}`);
  for (const end of ['min', 'max']) for (const k of ['x', 'y', 'z'])
    if (!(Math.abs(v.bbox_mm[end][k] - c.bbox_mm[end][k]) <= 1e-3)) out.push(`box ${end}.${k} ${v.bbox_mm[end][k]}, not ${c.bbox_mm[end][k]}`);
  return out;
}

const python = process.env.CAD_PYTHON;
afterEach(() => { if (python === undefined) delete process.env.CAD_PYTHON; else process.env.CAD_PYTHON = python; });

it('changes each registered bracket parameter on the native FreeCAD model, keeps its feature tree, and sets it back', { timeout: 1_800_000 }, async () => {
  expect(process.env.FREECAD_PYTHON, "set FREECAD_PYTHON to FreeCAD's bundled python.exe (L11 T1); this test fails rather than skips").toBeTruthy();
  process.env.CAD_PYTHON = process.env.FREECAD_PYTHON;
  expect(cases).toHaveLength(30);
  const dir = mkdtempSync(join(tmpdir(), 'cad-params-'));
  const ex = await Executor.open({ dbPath: join(dir, 'cad.db'), dataDir: dir, workerArgs: ['--adapter', 'freecad'], deadlineMs: () => 120_000, approve: async () => 'approved' });
  try {
    for (const o of BRACKET) expect((await ex.execute(o, { requestId: 'params' })).status, o.id).toBe('succeeded');
    const tree = JSON.stringify((await ex.view('bracket')).view!.tree);
    const lines: string[] = [];
    let passed = 0;
    for (const c of cases) {
      const set = async (id: string, value: number) => {
        const out = await ex.execute(op(id, 'modify_dimension', { parameter: c.parameter, value: mm(value) }), { requestId: 'params' });
        return out.status === 'succeeded' ? null : `${id} ${out.status}: ${JSON.stringify(out.error)}`;
      };
      const failed = await set(`m-${c.id}`, c.value_mm);
      const v = (await ex.inspect('bracket')).verification;
      const p = failed ? [failed] : caseProblems(v, c);
      if (JSON.stringify((await ex.view('bracket')).view!.tree) !== tree) p.push('the feature tree changed');
      const back = await set(`r-${c.id}`, DEFAULTS[c.parameter]);
      p.push(...(back ? [back] : oracleProblems((await ex.inspect('bracket')).verification).map((s) => `set back: ${s}`)));
      if (!p.length) passed++;
      lines.push(`${p.length ? 'FAIL' : 'PASS'} ${c.id}: ${p.length ? p.join('; ') : `volume ${v.volume_mm3.toFixed(4)} of ${c.volume_mm3.toFixed(4)}`}`);
    }
    console.log([...lines, `parameters: ${passed} of ${cases.length}`].join('\n'));
    expect(lines.filter((l) => l.startsWith('FAIL'))).toEqual([]);
  } finally {
    ex.close();
  }
});
