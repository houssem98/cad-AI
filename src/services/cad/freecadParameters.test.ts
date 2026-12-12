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

// L13 T3: the fillet is found by position, not by index: its four quarter arcs (radius R, at z 0 and T) must sit at the base's two
// corners at its largest x, wherever FreeCAD's own edge numbers moved.
function filletProblems(edges: any[], c: any): string[] {
  const p: Record<string, number> = { ...DEFAULTS, [c.parameter]: c.value_mm };
  const x1 = 40 + p['b1.width'] / 2, y0 = 25 - p['b1.height'] / 2, y1 = 25 + p['b1.height'] / 2, T = p['b2.depth'], R = p['b6.radius'], k = R / Math.SQRT2;
  const want = [[x1 - R + k, y0 + R - k], [x1 - R + k, y1 - R + k]].flatMap(([x, y]) => [[x, y, 0], [x, y, T]]);
  const arcs = edges.filter((e) => e.type === 'CIRCLE' && Math.abs(e.length - (Math.PI * R) / 2) <= 2e-3);
  const out = want.filter((w) => !arcs.some((a) => a.center.every((v: number, i: number) => Math.abs(v - w[i]) <= 2e-3))).map((w) => `no fillet arc at ${w.map((v) => v.toFixed(3))}`);
  if (arcs.length !== 4) out.push(`${arcs.length} fillet arcs`);
  return out;
}
// L13 T5 (council C6): a change keeps FreeCAD's own objects; a replay into the same document would make objects with new names.
const natives = (record: any): any[] => ([] as any[]).concat(record?.cadCommand?.native ?? []);
const newObjects = (record: any, built: Set<string>): string[] => natives(record).map((n) => n.name).filter((n) => !built.has(n));
const nativeFillet = (record: any): string[] | undefined =>
  ([] as any[]).concat(record?.cadCommand?.native ?? []).find((n) => n.type === 'PartDesign::Fillet')?.Base?.[1];

const python = process.env.CAD_PYTHON;
afterEach(() => { if (python === undefined) delete process.env.CAD_PYTHON; else process.env.CAD_PYTHON = python; });

it('changes each registered bracket parameter on the native FreeCAD model, keeps its feature tree, and sets it back', { timeout: 1_800_000 }, async () => {
  expect(process.env.FREECAD_PYTHON, "set FREECAD_PYTHON to FreeCAD's bundled python.exe (L11 T1); this test fails rather than skips").toBeTruthy();
  process.env.CAD_PYTHON = process.env.FREECAD_PYTHON;
  expect(cases).toHaveLength(30);
  const dir = mkdtempSync(join(tmpdir(), 'cad-params-'));
  // the production deadlines (council C1)
  const ex = await Executor.open({ dbPath: join(dir, 'cad.db'), dataDir: dir, workerArgs: ['--adapter', 'freecad'], approve: async () => 'approved' });
  try {
    let built: string[] | undefined;
    const objects = new Set<string>();
    for (const o of BRACKET) {
      const out = await ex.execute(o, { requestId: 'params' });
      expect(out.status, o.id).toBe('succeeded');
      if (o.id === 'b6') built = nativeFillet(out.record);
      natives(out.record).forEach((n) => objects.add(n.name));
    }
    expect(objects.size, 'the build records name its FreeCAD objects').toBeGreaterThan(5);
    expect(newObjects({ cadCommand: { native: [{ name: 'Pad099' }] } }, objects), 'a planted new object is caught').toEqual(['Pad099']);
    expect(built, 'the fillet record names its native edges').toHaveLength(2);
    const native = JSON.stringify(built);
    // A planted fault: the default bracket's arcs are where its own size puts them, and the check refuses them 1 mm away.
    const start = (await ex.inspect('bracket')).result.edges;
    expect(filletProblems(start, { parameter: 'b1.width', value_mm: 80 })).toEqual([]);
    expect(filletProblems(start, { parameter: 'b1.width', value_mm: 82 })).toHaveLength(4);
    const tree = JSON.stringify((await ex.view('bracket')).view!.tree);
    expect(tree, "FreeCAD's tree is read").not.toBe('null');
    const lines: string[] = [], renumbered: string[] = [];
    let passed = 0, slowest = 0;
    for (const c of cases) {
      let record: any;
      const set = async (id: string, value: number) => {
        const t0 = Date.now();
        const out = await ex.execute(op(id, 'modify_dimension', { parameter: c.parameter, value: mm(value) }), { requestId: 'params' });
        slowest = Math.max(slowest, Date.now() - t0);
        record = out.record;
        return out.status === 'succeeded' ? null : `${id} ${out.status}: ${JSON.stringify(out.error)}`;
      };
      const failed = await set(`m-${c.id}`, c.value_mm);
      const looked = await ex.inspect('bracket'), v = looked.verification;
      const p = failed ? [failed] : [...caseProblems(v, c), ...filletProblems(looked.result.edges, c), ...newObjects(record, objects).map((n) => `FreeCAD made a new object ${n}`)];
      const edges = nativeFillet(record);
      if (!failed && JSON.stringify(edges) !== native) renumbered.push(`${c.id} ${edges?.join(',')}`);
      if (JSON.stringify((await ex.view('bracket')).view!.tree) !== tree) p.push('the feature tree changed');
      const back = await set(`r-${c.id}`, DEFAULTS[c.parameter]);
      p.push(...(back ? [back] : oracleProblems((await ex.inspect('bracket')).verification).map((s) => `set back: ${s}`)));
      if (!p.length) passed++;
      lines.push(`${p.length ? 'FAIL' : 'PASS'} ${c.id}: ${p.length ? p.join('; ') : `volume ${v.volume_mm3.toFixed(4)} of ${c.volume_mm3.toFixed(4)}`}`);
    }
    console.log([...lines, `parameters: ${passed} of ${cases.length}`, `slowest change ${slowest} ms`, `fillet native edges ${JSON.parse(native).join(',')}; renumbered by ${renumbered.length}: ${renumbered.join('; ')}`].join('\n'));
    expect(lines.filter((l) => l.startsWith('FAIL'))).toEqual([]);
    expect(renumbered.length, 'at least one case renumbers the fillet edges in FreeCAD').toBeGreaterThan(0);
  } finally {
    ex.close();
  }
});
