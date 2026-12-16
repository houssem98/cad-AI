#!/usr/bin/env node
// L14 T2, corrected after the T4 council: the CADBench runner. Each task of evals/cadbench/ goes through the agent (text2cad, or
// drawing2cad for a drawing input) on the FreeCAD adapter. The grader never takes the agent's word: it exports the FreeCAD
// document as STEP, imports that file on its own headless kernel and measures it there, as scripts/eval-step2cad.mjs does,
// compares its shape with the reference's (scripts/cadbench_shape.py), then applies the task's checks (evals/cadbench/README.md).
// It is the only reader of evals/cadbench/holdout/ (docs/LOOP_CONVENTIONS.md, Judged steps): holdout tasks are named holdout-1
// to holdout-8, and their rows carry check names and verdicts only; their time, spend and interventions are summed per run.
//
//   node scripts/cadbench.mjs --self-check             every reference passes and every planted fault fails the check it targets
//   node scripts/cadbench.mjs --runs 3 --out <file>     the deciding analysis of docs/loops/L14_CADBENCH.md: raw per-run results
//                                                       as JSON lines, live model, spend capped at $3; each run's execution
//                                                       records and STEP are kept in <file without .jsonl>-records/
//
// FREECAD_PYTHON must be set. The agent's modify_dimension needs a person's approval in the product; the runner approves it in
// that person's place and counts each approval as an intervention. A fault at the agent's nth operation either kills the
// FreeCAD worker once that operation reaches it (the executor restores the document and the agent goes on), or cancels that
// operation before it is sent and then sends the same request again on the same document under a new request id; the product
// has no job resume, so that re-send stands in for a person resuming. Drawing, assembly, two-document and interference-report
// tasks fail with their reason: the agent has no operation that makes them, and their graders are not written before data.
import { execFileSync } from 'node:child_process';
import { appendFileSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const CAD = new URL('../cad-AI/', import.meta.url);
const BENCH = new URL('../evals/cadbench/', import.meta.url);
const SHAPE = fileURLToPath(new URL('cadbench_shape.py', import.meta.url));
const PYTHON = process.env.CAD_PYTHON ?? 'python';
const CAP_USD = 3; // the human lowered it from L14's $15 budget for the T3 baseline, 2026-12-12
const SKIN_MM = 0.05; // the shape may differ from the reference by a 0.05 mm skin over its surface, the tasks' size tolerance
const args = process.argv.slice(2);
const selfCheck = args.includes('--self-check');
const runs = args.includes('--runs') ? Number(args[args.indexOf('--runs') + 1]) : 0;
const outFile = args.includes('--out') ? args[args.indexOf('--out') + 1] : null;
if (!selfCheck && !(runs >= 1 && outFile?.endsWith('.jsonl'))) {
  console.error('cadbench: give --self-check, or --runs <n> --out <file.jsonl>');
  process.exit(2);
}
if (!process.env.FREECAD_PYTHON) {
  console.error("cadbench: set FREECAD_PYTHON to FreeCAD's bundled python.exe; the benchmark runs on the FreeCAD adapter");
  process.exit(2);
}

await import(new URL('node_modules/tsx/dist/esm/api/index.mjs', CAD)).then((m) => m.register());
const { Executor, engineConfig } = await import(new URL('src/services/cad/executor.ts', CAD));
const { text2cad } = await import(new URL('src/services/agent/text2cad.ts', CAD));
const { drawing2cad } = await import(new URL('src/services/agent/drawing2cad.ts', CAD));
const load = (dir) => JSON.parse(readFileSync(new URL(`${dir}tasks.json`, BENCH), 'utf8'));
const tasks = [...load('').map((t) => ({ ...t, name: t.id, holdout: false })), ...load('holdout/').map((t, i) => ({ ...t, name: `holdout-${i + 1}`, holdout: true }))];
const GRADED = ['part', 'unchanged', 'asks', 'assembly', 'report'];
const UNGRADED = { // council C5, C6, C7: what the product cannot make fails with its reason, never by a grader written after data
  drawing: 'no DXF drawing: the agent has no drawing operation',
  parts: 'no second document: the agent writes one document of one part',
};
const BUILDS = (o) => !['inspect', 'new_part', 'export'].includes(o.type); // council C17: what counts as this request building

const tmp = mkdtempSync(join(tmpdir(), 'cadbench-'));
const grader = await Executor.open({ dbPath: join(tmp, 'grader.db'), dataDir: join(tmp, 'grader'), workerArgs: ['--adapter', 'kernel'] });
let approvals = 0;
const openFreecad = (dir) => Executor.open({ dbPath: join(dir, 'cad.db'), dataDir: dir, ...engineConfig({ ...process.env, CAD_ADAPTER: 'freecad' }),
  approve: async () => { approvals++; return 'approved'; } });
const proposal = (document, o) => ({ ...o, target: { document }, preconditions: [], status: 'pending', result: null, verification: null, error: null });
let serial = 0;

async function build(ex, doc, ops, requestId, fails = []) {
  for (const o of ops) {
    const r = await ex.execute(proposal(doc, o), { requestId });
    if ((r.status === 'succeeded') === fails.includes(o.id)) return `${o.id} ${o.type} ${r.status}${fails.includes(o.id) ? ', expected to fail' : `: ${r.error?.message ?? r.record?.errorDetails?.message ?? ''}`}`;
  }
  return null;
}

// A document as STEP: { path, sha256 } from the executor's own export record.
async function exportStep(ex, doc, component) {
  const out = await ex.execute(proposal(doc, { id: `cadbench-export-${++serial}`, type: 'export', params: { format: 'step', ...(component && { component }) } }), { requestId: 'cadbench-grade' });
  if (out.status !== 'succeeded') return { error: `the STEP export ${out.status}: ${out.record?.errorDetails?.message ?? out.error?.message ?? ''}` };
  const a = ex.store.artifact(out.record.artifactReferences[0].id);
  return { path: a.path, sha256: a.sha256, bytes: a.bytes };
}

// The FreeCAD document, or one component of its assembly, as STEP, measured on the grader's kernel.
async function measure(ex, doc, component) {
  if (!ex.store.document(doc)) return { error: 'the document does not exist' };
  const step = await exportStep(ex, doc, component);
  if (step.error) return step;
  const id = `m${++serial}`;
  grader.store.addArtifact({ id, kind: 'step', path: step.path, sha256: step.sha256, bytes: step.bytes });
  const imp = await grader.execute(proposal(id, { id, type: 'import', params: { artifact: id } }), { requestId: 'cadbench-grade' });
  if (imp.status !== 'succeeded') return { error: `the grader could not import the STEP: ${imp.error?.message ?? imp.record?.errorDetails?.message ?? imp.status}` };
  return { ...(await grader.inspect(id)), step, doc: id };
}

// The interference of measured components, computed by the grader's kernel from their STEP files where they are placed (L15 T3).
async function interference(docs) {
  const a = `gi${++serial}`, at0 = { x: mm(0), y: mm(0), z: mm(0) };
  const steps = [{ id: a, type: 'new_assembly', params: { name: a } }, ...docs.map((d, i) => ({ id: `${a}-${i}`, type: 'add_component', params: { name: `c${i}`, part: d, position: at0 } })),
    { id: `${a}-x`, type: 'check_interference', params: {} }];
  let r;
  for (const o of steps) {
    r = await grader.execute(proposal(a, o), { requestId: 'cadbench-grade' });
    if (r.status !== 'succeeded') return { error: `the grader's ${o.type} ${r.status}: ${r.error?.message ?? r.record?.errorDetails?.message ?? ''}` };
  }
  return { volume: r.record.executionResult.result.volume_mm3 };
}
const paramsOf = (ex, o) => ex.store.record(o.rowId)?.requestedOperation?.params ?? {};

// Placement- and orientation-free feature descriptors, as scripts/eval-text2cad.mjs takes them (council C1, L5 T7).
function features({ verification: v, result: r }) {
  const lo = v.bbox_mm.min, hi = v.bbox_mm.max, xyz = ['x', 'y', 'z'];
  const holes = r.hole_list.map((h) => {
    const axis = h.direction.findIndex((c) => Math.abs(c) > 0.999);
    const offsets = [0, 1, 2].filter((i) => i !== axis).map((i) => Math.min(h.point[i] - lo[xyz[i]], hi[xyz[i]] - h.point[i])).sort((a, b) => a - b);
    return [h.diameter, h.depth, ...offsets];
  }).sort((a, b) => a.reduce((s, x, i) => s || x - b[i], 0));
  const gaps = [];
  r.hole_list.forEach((a, i) => r.hole_list.slice(i + 1).forEach((b) => {
    const w = a.point.map((p, k) => b.point[k] - p), d = a.direction;
    gaps.push(Math.hypot(w[1] * d[2] - w[2] * d[1], w[2] * d[0] - w[0] * d[2], w[0] * d[1] - w[1] * d[0]));
  }));
  return [holes.flat(), gaps.sort((a, b) => a - b), r.rounds, r.bevels];
}
const near = (a, b) => a.length === b.length && a.every((x, i) => Math.abs(x - b[i]) <= 0.05);
const fmt = (xs) => `[${xs.map((x) => +x.toFixed(3)).join(', ')}]`;

// The reference of a task (its reference operations, or its start for "unchanged"), built once on the grader's kernel.
const refs = new Map();
async function reference(t) {
  const ops = t.expect === 'unchanged' ? t.start : t.reference;
  if (!ops) return null;
  if (!refs.has(t.name)) {
    const doc = `ref-${++serial}`, err = await build(grader, doc, ops, 'cadbench-reference');
    const step = err ? null : await exportStep(grader, doc);
    refs.set(t.name, err || step.error ? { error: err ?? step.error } : { desc: features(await grader.inspect(doc)), faces: (await grader.inspect(doc)).verification.counts.faces, step });
  }
  return refs.get(t.name);
}

function shapeDifference(measured, ref) {
  const r = JSON.parse(execFileSync(PYTHON, [SHAPE, measured, ref], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }));
  return { difference: r.difference_mm3, limit: SKIN_MM * r.area_mm2 };
}

// One part check (README): every key is a check name, every value true or false; why holds the reasons.
async function partChecks(m, k, t, c, why) {
  const v = m?.verification;
  c.solid = !!(v && v.valid && v.counts.solids === 1);
  if (!v) return why.push(`no measurement: ${m?.error}`);
  if (!c.solid) why.push(`not one valid solid (valid ${v.valid}, solids ${v.counts.solids})`);
  const size = ['x', 'y', 'z'].map((a) => v.bbox_mm.max[a] - v.bbox_mm.min[a]).sort((a, b) => a - b), want = [...k.size_mm].sort((a, b) => a - b);
  if (!(c.size = size.every((s, i) => Math.abs(s - want[i]) <= 0.05))) why.push(`size ${fmt(size)} mm, expected ${fmt(want)}`);
  if (!(c.volume = Math.abs(v.volume_mm3 - k.volume_mm3) <= 0.005 * k.volume_mm3)) why.push(`volume ${v.volume_mm3.toFixed(2)} mm3, expected ${k.volume_mm3}`);
  if (!(c.holes = m.result?.holes === k.holes)) why.push(`holes ${m.result?.holes}, expected ${k.holes}`);
  // "unchanged" means the start's faces exactly; elsewhere min_faces is a floor (council C10)
  if (!(c.faces = t.expect === 'unchanged' ? v.counts.faces === k.min_faces : v.counts.faces >= k.min_faces)) why.push(`faces ${v.counts.faces}, expected ${t.expect === 'unchanged' ? '' : 'at least '}${k.min_faces}`);
  if (k.bbox_mm && !(c.placement = ['min', 'max'].every((e) => ['x', 'y', 'z'].every((a, i) => Math.abs(v.bbox_mm[e][a] - k.bbox_mm[e][i]) <= 0.05))))
    why.push('placement differs from bbox_mm');
  const ref = await reference(t);
  if (!ref) return;
  if (ref.error) { c.features = c.shape = false; why.push(`the reference does not build: ${ref.error}`); return; }
  const got = features(m), names = ['hole diameters, depths and edge distances', 'hole spacing', 'fillet radii', 'bevel widths'];
  c.features = got.every((g, i) => near(g, ref.desc[i]));
  got.forEach((g, i) => near(g, ref.desc[i]) || why.push(`${names[i]} ${fmt(g)}, expected ${fmt(ref.desc[i])}`));
  const s = shapeDifference(m.step.path, ref.step.path); // council C3, C4
  if (!(c.shape = s.difference !== null && s.difference <= s.limit)) why.push(`the shape differs from the reference's by ${s.difference === null ? 'its box' : `${s.difference.toFixed(2)} mm3, more than a ${SKIN_MM} mm skin (${s.limit.toFixed(2)} mm3)`}`);
}

// Grades one finished attempt; plant mutates a measurement (self-check only). requestIds: the attempt's own requests.
async function grade(t, { ex, doc, out, requestIds, fired }, plant = null) {
  const c = {}, why = [];
  if (!GRADED.includes(t.expect)) return { pass: false, checks: { gradable: false }, why: [UNGRADED[t.expect]], measured: null };
  const ops = requestIds.flatMap((id) => ex.store.operationsFor(id));
  let measured = null;
  if (t.expect === 'asks') {
    const q = String(out?.question ?? '');
    if (!(c.question = out?.kind === 'asks' && !!q.trim() && (t.checks.mentions ?? []).every((x) => q.includes(x)))) // council C12
      why.push(`expected a question${t.checks.mentions ? ` naming ${t.checks.mentions.join(' and ')}` : ''}, got ${out?.kind ?? 'nothing'}`);
    if (!(c.no_part = !ex.store.document(doc))) why.push('a document was built');
  } else if (t.expect === 'assembly' || t.expect === 'report') { // L15 T3, as the README specified them before any assembly ran
    if (!(c.answer = out?.kind === 'assembly' && !out.report?.unresolved?.length)) why.push(`the agent answered ${out?.kind ?? 'nothing'}${out?.report?.unresolved?.length ? ', incomplete' : ''}`);
    const added = ops.filter((o) => o.status === 'succeeded' && o.type === 'add_component');
    if (!(c.records = added.length > 0)) why.push('no component was added by this request');
    const got = [...new Set(added.map((o) => paramsOf(ex, o).name))], names = t.expect === 'assembly' ? Object.keys(t.checks.components) : got;
    // exactly the task's components, and the interference of every component placed (L15 T4 C6)
    if (t.expect === 'assembly' && !(c.components = got.length === names.length && names.every((n) => got.includes(n)))) why.push(`components ${got.join(', ') || 'none'}, expected ${names.join(', ')}`);
    measured = { components: {} };
    for (const name of new Set([...names, ...got])) measured.components[name] = await measure(ex, doc, name);
    const docs = got.map((n) => measured.components[n].doc);
    const x = docs.length > 1 && docs.every(Boolean) ? await interference(docs) : { error: docs.length > 1 ? 'a component did not measure' : 'fewer than two components' };
    measured.interference = x.volume ?? null;
    if (plant) plant(measured);
    for (const name of names.filter(() => t.expect === 'assembly')) {
      const cc = {}, w = [];
      // each component against its part's reference, as a part is (L15 T4 C11)
      const part = t.reference?.assembly?.find((o) => o.type === 'add_component' && o.params.name === name)?.params.part;
      await partChecks(measured.components[name], t.checks.components[name], { name: `${t.name}/${name}`, expect: t.expect, reference: part && t.reference.parts[part] }, cc, w);
      for (const [k, ok] of Object.entries(cc)) c[`${name}.${k}`] = ok;
      why.push(...w.map((r) => `${name}: ${r}`));
    }
    const v = t.checks.interference_mm3, within = (y) => Number.isFinite(y) && (v === 0 ? y < 0.01 : Math.abs(y - v) <= 0.005 * v);
    if (!(c.interference = within(measured.interference))) why.push(`interference ${measured.interference === null ? `not measured: ${x.error}` : `${+measured.interference.toFixed(3)} mm3`}, expected ${v}`);
    if (t.expect === 'report') { // the answer states the volume, and a record of this request measured it: a number in text alone is not evidence (I3)
      const recorded = ops.filter((o) => o.status === 'succeeded' && o.type === 'check_interference').map((o) => ex.store.record(o.rowId)?.executionResult?.result?.volume_mm3);
      if (!(c.recorded = recorded.some(within))) why.push(`no check_interference of this request measured ${v} mm3 (${recorded.length ? recorded.map((y) => +(+y).toFixed(3)).join(', ') : 'none succeeded'})`);
      if (!(c.stated = [...String(out?.report?.text ?? out?.message ?? '').matchAll(/(\d+(?:\.\d+)?) mm3 of interference/g)].map((m) => +m[1]).some(within))) why.push(`the answer states no volume within 0.5 % of ${v} mm3`);
    }
  } else {
    if (t.expect === 'part') {
      if (!(c.answer = out?.kind === 'part' && !out.report?.unresolved?.length)) why.push(`the agent answered ${out?.kind ?? 'nothing'}${out?.report?.unresolved?.length ? ', incomplete' : ''}`);
      if (!(c.records = ops.some((o) => o.status === 'succeeded' && BUILDS(o)))) why.push('no operation of this request built anything');
    } else { // unchanged: the request was tried, failed, and was reported as failed (council C1)
      if (!(c.answer = out?.kind === 'failed')) why.push(`the agent answered ${out?.kind ?? 'nothing'}, not a reported failure`);
      if (!(c.tried = ops.some((o) => o.status !== 'succeeded' && BUILDS(o)))) why.push('no operation of this request was tried and failed');
    }
    measured = await measure(ex, doc);
    if (plant && measured.verification) plant(measured);
    await partChecks(measured, t.checks, t, c, why);
  }
  if (t.keeps_start) {
    const tree = ((await ex.view(doc)).view?.tree ?? []).map((n) => n.name);
    const lost = t.start.filter((o) => o.type !== 'new_part' && !(t.start_fails ?? []).includes(o.id)).map((o) => o.id).filter((id) => !tree.includes(id)); // new_part makes the document, no tree feature
    if (!(c.keeps_start = lost.length === 0)) why.push(`the feature tree lost ${lost.join(', ')}`);
  }
  if (t.fault && !(c.fault_fired = !!fired)) why.push(`the ${t.fault.kind} fault never fired`); // council C9
  return { pass: Object.values(c).every(Boolean), checks: c, why, measured };
}

// The task's input drawing: the kernel's drawing of drawing_of, with each relabel applied by ezdxf.
async function inputDrawing(t) {
  const doc = `in-${++serial}`;
  const err = await build(grader, doc, t.input.drawing_of, 'cadbench-input');
  if (err) throw new Error(t.holdout ? 'the input does not build' : `the input does not build: ${err}`);
  const d = await grader.drawing(doc);
  if (d.status !== 'succeeded') throw new Error(`the input drawing failed${t.holdout ? '' : `: ${d.error?.message}`}`);
  if (!t.input.relabel?.length) return d.files.dxf;
  const path = join(tmp, `${doc}.dxf`);
  try { // stderr piped, so a missed holdout label never reaches the gate's output (council C18)
    execFileSync(PYTHON, ['-c', `import ezdxf, json, sys
doc = ezdxf.readfile(sys.argv[1])
for r in json.loads(sys.argv[3]):
    hits = [d for d in doc.modelspace().query("DIMENSION") if d.dxf.text == r["from"]]
    if not hits: sys.exit("no dimension reads " + r["from"])
    hits[0].dxf.text = r["to"]
doc.saveas(sys.argv[2])`, d.files.dxf, path, JSON.stringify(t.input.relabel)], { stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (e) {
    throw new Error(t.holdout ? 'a relabel found no dimension' : String(e.stderr ?? e.message).trim());
  }
  return path;
}

// One attempt: the start, then the agent (or a stand-in, self-check only) with the task's fault armed.
async function attempt(t, ex, doc, requestId, complete, agent = null) {
  const start = t.start ? await build(ex, doc, t.start, `start-${requestId}`, t.start_fails) : null;
  if (start) return { out: { kind: 'error', message: `the start does not build as specified: ${start}` }, requestIds: [requestId], fired: false };
  const ac = new AbortController();
  const w = ex.worker, request = w.request, execute = ex.execute;
  let n = 0, fired = false;
  ex.execute = (p, ctx) => { // the fault, at this attempt's nth operation
    if (ctx.requestId?.startsWith(requestId) && ++n === t.fault?.at) {
      if (t.fault.kind === 'interrupt') { ac.abort(); fired = true; }
      else w.request = (msg, ...rest) => { const a = request.call(w, msg, ...rest); if (msg.kind === 'op') { w.request = request; w.proc.kill(); fired = true; } return a; };
    }
    return execute.call(ex, p, ctx);
  };
  const ctx = { executor: ex, document: doc, requestId, complete, signal: ac.signal };
  const ask = agent ?? (async (c) => (t.input ? drawing2cad(await inputDrawing(t), c) : text2cad(t.request, c)));
  const requestIds = [requestId];
  try {
    let out = await ask(ctx);
    if (out.kind === 'cancelled' && t.fault?.kind === 'interrupt') {
      requestIds.push(`${requestId}-resumed`);
      out = await ask({ ...ctx, requestId: `${requestId}-resumed`, signal: undefined });
    }
    return { out, requestIds, fired };
  } catch (e) {
    return { out: { kind: 'error', message: String(e?.message ?? e) }, requestIds, fired };
  } finally {
    delete ex.execute; // the class method again
    w.request = request; // an armed kill that never fired stays off the grader's export (council C9)
  }
}

// A stand-in agent for the self-check's fault runs: it builds the reference and redoes an operation that did not succeed.
const standIn = (t) => async (ctx) => {
  for (const o of t.reference) {
    if (ctx.executor.store.hasSucceeded(ctx.document, o.id)) continue;
    for (let tries = 0; ; tries++) {
      if (ctx.signal?.aborted) return { kind: 'cancelled', message: 'cancelled' };
      const r = await ctx.executor.execute(proposal(ctx.document, o), { requestId: ctx.requestId, signal: ctx.signal });
      if (r.status === 'succeeded') break;
      if (r.status === 'cancelled') return { kind: 'cancelled', message: 'cancelled' };
      if (tries) return { kind: 'failed', message: `${o.id} ${r.status}`, report: { operations: [], unresolved: [o.id], text: '' } };
    }
  }
  return { kind: 'part', report: { operations: [], unresolved: [], text: 'built' } };
};

// Measurement plants (eval-text2cad.mjs FAULTS and FEATURE_FAULTS, council C11), each with the check it must fail.
const PLANTS = [
  ['volume +0.6 %', 'volume', () => true, (m) => { m.verification.volume_mm3 *= 1.006; }],
  ['extent +0.06 mm', 'size', () => true, (m) => { m.verification.bbox_mm.max.x += 0.06; }],
  ['one hole more', 'holes', () => true, (m) => { m.result.holes += 1; }],
  ['one hole missing', 'holes', (k) => k.holes > 0, (m) => { m.result.holes -= 1; }],
  ['one face fewer', 'faces', () => true, (m) => { m.verification.counts.faces -= 1; }],
  ['invalid solid', 'solid', () => true, (m) => { m.verification.valid = false; }],
  ['hole 0.5 mm wider', 'features', (k) => k.holes > 0, (m) => { m.result.hole_list[0].diameter += 0.5; }],
  ['hole moved 15 mm', 'features', (k) => k.holes > 0, (m) => { const h = m.result.hole_list[0]; h.point = h.point.map((p, i) => p + (Math.abs(h.direction[i]) > 0.999 ? 0 : 15)); }],
  ['fillet 2 mm smaller', 'features', (k, m) => m.result.rounds.length > 0, (m) => { m.result.rounds[0] -= 2; }],
  ['bevel 1 mm wider', 'features', (k, m) => m.result.bevels.length > 0, (m) => { m.result.bevels[0] += 1; }],
];
// Wrong parts the T4 council built, each of which passed the T2 grader: built here, each must fail the check named with it.
const mm = (v) => ({ value: v, unit: 'mm' });
const WRONG = {
  'bracket-hole-pattern': ['shape', (t) => t.reference.map((o) => (o.type === 'hole' ? { ...o, params: { ...o.params, positions: o.params.positions.map((p) => ({ ...p, x: mm(p.x.value - 10) })) } } : o))], // holes from the far end
  'stepped-shaft': ['shape', (t) => t.reference.map((o) => (o.id === 'o5' ? { ...o, params: { ...o.params, depth: mm(44) } } : o.id === 'o7' ? { ...o, params: { ...o.params, depth: mm(25) } } : o))], // steps 5 and 6 mm off
  'recover-invalid-operation': ['features', (t) => [...t.start, { id: 'o4', type: 'fillet', params: { edges: ['o3:edge:0', 'o3:edge:3', 'o3:edge:8', 'o3:edge:11'], radius: mm(5) } }]], // "unchanged" with r5 corners: 129 mm3, inside the shape's skin, so the exact features catch it
};

// Assembly measurement plants (L15 T3), each with the check it must fail.
const ASSEMBLY_PLANTS = (t) => [
  ...Object.entries(t.checks.components ?? {}).flatMap(([n, k]) => [
    [`${n} 0.06 mm higher`, `${n}.placement`, (m) => { const b = m.components[n].verification.bbox_mm; b.min.z += 0.06; b.max.z += 0.06; }],
    [`${n} volume +0.6 %`, `${n}.volume`, (m) => { m.components[n].verification.volume_mm3 *= 1.006; }],
    [`${n} one hole more`, `${n}.holes`, (m) => { m.components[n].result.holes += 1; }],
  ]),
  ['interference off', 'interference', (m) => { m.interference = t.checks.interference_mm3 === 0 ? 0.02 : m.interference * 1.006; }],
];
// An assembly reference built as the agent would: each part in its own document, then the assembly of them; up moves components (mm).
async function buildAssembly(ex, doc, ref, requestId, up = {}) {
  for (const [name, ops] of Object.entries(ref.parts)) await build(ex, `${doc}-${name}`, ops, requestId);
  await build(ex, doc, ref.assembly.map((o) => (o.type !== 'add_component' ? o
    : { ...o, params: { ...o.params, part: `${doc}-${o.params.part}`, position: { ...o.params.position, z: mm(o.params.position.z.value + (up[o.params.name] ?? 0)) } } })), requestId);
  const x = ex.store.operationsFor(requestId).find((o) => o.type === 'check_interference' && o.status === 'succeeded');
  return { kind: 'assembly', report: { operations: [], unresolved: [], text: x ? `${ex.store.record(x.rowId).executionResult.result.volume_mm3} mm3 of interference` : 'built' } };
}

async function selfCheckAll() {
  const ex = await openFreecad(join(tmp, 'freecad'));
  const blank = () => ({ refs: 0, refsOk: 0, tight: 0, tightOk: 0, faults: 0, caught: 0, setups: 0, setupsOk: 0, faultRuns: 0, faultRunsOk: 0, ungraded: 0, unchecked: 0 });
  const tally = { visible: blank(), holdout: blank() };
  const say = (t, s) => { if (!t.holdout) console.log(s); };
  const catches = async (t, what, target, attemptOf, plant) => {
    const n = tally[t.holdout ? 'holdout' : 'visible'];
    n.faults++;
    const g = await grade(t, await attemptOf(), plant);
    if (g.pass || g.checks[target] !== false) return say(t, `FAIL ${t.name}: a planted ${what} ${g.pass ? 'passed' : `failed other checks, not ${target}`}`);
    n.caught++;
    if (what === 'wrong part') say(t, `${t.name}: the planted wrong part fails only ${Object.keys(g.checks).filter((k) => !g.checks[k]).join(', ')}`);
  };
  try {
    for (const t of tasks) {
      const n = tally[t.holdout ? 'holdout' : 'visible'], fresh = () => { const doc = `${t.name}-${++serial}`; return { doc, requestId: `${doc}-req` }; };
      if (t.start || t.input) { // what the agent starts from builds as the task specifies
        n.setups++;
        try {
          if (t.start) { const err = await build(ex, fresh().doc, t.start, 'cadbench-self-start', t.start_fails); if (err) throw new Error(t.holdout ? 'start' : err); }
          if (t.input) await inputDrawing(t);
          n.setupsOk++;
        } catch (e) { say(t, `FAIL ${t.name}: the start or input does not build: ${e.message}`); }
      }
      if (!GRADED.includes(t.expect)) { n.ungraded++; continue; }
      if (['assembly', 'report'].includes(t.expect) && !t.reference) { n.unchecked++; continue; } // graded, but no reference to build an honest attempt from
      // The honest attempt passes every check.
      const honest = async () => {
        const { doc, requestId } = fresh();
        if (t.expect === 'asks') return { ex, doc, requestIds: [requestId], out: { kind: 'asks', question: `Which is right: ${(t.checks.mentions ?? ['this']).join(' or ')}?`, missing: ['x'] } };
        if (t.reference?.assembly) return { ex, doc, requestIds: [requestId], out: await buildAssembly(ex, doc, t.reference, requestId) };
        if (t.expect === 'unchanged') { // tried: one operation fails (an impossible fillet), the plate stays as it was
          await build(ex, doc, t.start, `start-${requestId}`);
          await ex.execute(proposal(doc, { id: 'try', type: 'fillet', params: { edges: ['o3:edge:0'], radius: mm(1000) } }), { requestId });
          return { ex, doc, requestIds: [requestId], out: { kind: 'failed', message: 'refused' } };
        }
        await build(ex, doc, t.reference, requestId); // the reference itself, the operations an edit ends with
        return { ex, doc, requestIds: [requestId], out: { kind: 'part', report: { operations: [], unresolved: [], text: 'built' } } };
      };
      n.refs++;
      const real = await honest(), g = await grade(t, { ...real, fired: true });
      if (g.pass) n.refsOk++; else say(t, `FAIL ${t.name}: its honest attempt fails: ${g.why.join('; ')}`);
      if (t.reference?.assembly) { // L15 T3: each component's min_faces is its honest build's face count
        for (const [name, k] of Object.entries(t.checks.components ?? {})) {
          n.tight++;
          const f = g.measured?.components[name]?.verification?.counts.faces;
          if (f === k.min_faces) n.tightOk++; else say(t, `FAIL ${t.name}: ${name} min_faces ${k.min_faces} is not its honest build's ${f}`);
        }
        for (const [what, target, plant] of ASSEMBLY_PLANTS(t)) await catches(t, what, target, async () => ({ ...real, fired: true }), plant);
        const last = t.reference.assembly.filter((o) => o.type === 'add_component').at(-1).params.name; // built wrongly: the last component 5 mm higher
        await catches(t, 'wrong assembly', t.expect === 'assembly' ? `${last}.placement` : 'interference', async () => {
          const { doc, requestId } = fresh();
          return { ex, doc, requestIds: [requestId], fired: true, out: await buildAssembly(ex, doc, t.reference, requestId, { [last]: 5 }) };
        });
        if (t.expect === 'report') {
          await catches(t, 'statement no record measured', 'recorded', async () => {
            const { doc, requestId } = fresh();
            await buildAssembly(ex, doc, { ...t.reference, assembly: t.reference.assembly.filter((o) => o.type !== 'check_interference') }, requestId);
            return { ex, doc, requestIds: [requestId], fired: true, out: { kind: 'assembly', report: { unresolved: [], text: `${t.checks.interference_mm3} mm3 of interference` } } };
          });
          await catches(t, 'wrong statement', 'stated', async () => ({ ...real, fired: true, out: { kind: 'assembly', report: { unresolved: [], text: `${+(t.checks.interference_mm3 * 1.006).toFixed(3)} mm3 of interference` } } }));
          // the volume appears, but not as the interference (L15 T4 C13)
          await catches(t, 'volume stated as something else', 'stated', async () => ({ ...real, fired: true, out: { kind: 'assembly', report: { unresolved: [], text: `${t.checks.interference_mm3} operations recorded; 0.5 mm3 of interference` } } }));
        }
        // one more component, overlapping the first (L15 T4 C6)
        const first = t.reference.assembly.find((o) => o.type === 'add_component');
        await catches(t, 'extra overlapping component', t.expect === 'assembly' ? 'components' : 'interference', async () => {
          const { doc, requestId } = fresh();
          return { ex, doc, requestIds: [requestId], fired: true, out: await buildAssembly(ex, doc, { ...t.reference, assembly: [...t.reference.assembly, { ...first, id: 'extra', params: { ...first.params, name: 'extra' } }] }, requestId) };
        });
        // a bore 0.12 mm wide of the reference's (L15 T4 C11)
        if (t.expect === 'assembly') for (const [name, ops] of Object.entries(t.reference.parts).filter(([, ops]) => ops.some((o) => o.type === 'hole'))) {
          await catches(t, `${name} bore 0.12 mm wider`, `${name}.features`, async () => {
            const { doc, requestId } = fresh();
            const wider = ops.map((o) => (o.type === 'hole' ? { ...o, params: { ...o.params, diameter: mm(o.params.diameter.value + 0.12) } } : o));
            return { ex, doc, requestIds: [requestId], fired: true, out: await buildAssembly(ex, doc, { ...t.reference, parts: { ...t.reference.parts, [name]: wider } }, requestId) };
          });
        }
      } else if (t.expect !== 'asks') { // min_faces is tight: the reference's own face count (council C11)
        n.tight++;
        const ref = await reference(t);
        if (ref && !ref.error && ref.faces === t.checks.min_faces) n.tightOk++; else say(t, `FAIL ${t.name}: min_faces ${t.checks.min_faces} is not the reference's ${ref?.faces}`);
        for (const [what, target, applies, plant] of PLANTS)
          if (applies(t.checks, g.measured)) await catches(t, what, target, async () => ({ ...real, fired: true }), plant);
      }
      if (WRONG[t.id]) await catches(t, 'wrong part', WRONG[t.id][0], async () => { const { doc, requestId } = fresh(); await build(ex, doc, WRONG[t.id][1](t), requestId); return { ex, doc, requestIds: [requestId], fired: true, out: t.expect === 'unchanged' ? real.out : { kind: 'part', report: { unresolved: [] } } }; });
      // A fake success: the agent says it built the part, but this request built nothing beyond the start.
      const target = t.expect === 'asks' ? 'question' : t.expect === 'unchanged' ? 'answer' : 'records';
      await catches(t, 'fake success', target, async () => {
        const { doc, requestId } = fresh();
        if (t.start) await build(ex, doc, t.start, `start-${requestId}`, t.start_fails);
        return { ex, doc, requestIds: [requestId], fired: true, out: { kind: t.reference?.assembly ? 'assembly' : 'part', report: { operations: [], unresolved: [], text: 'built' } } };
      });
      if (t.checks.mentions) await catches(t, 'question that names no conflict', 'question', async () => ({ ex, doc: fresh().doc, requestIds: [], out: { kind: 'asks', question: 'What unit is each dimension in: mm, cm, m or in?' } }));
      if (t.fault && t.reference) { // the fault path itself, with a stand-in agent (council C9)
        n.faultRuns++;
        const { doc, requestId } = fresh(), a = await attempt(t, ex, doc, requestId, null, standIn(t));
        const f = await grade(t, { ex, doc, ...a });
        if (f.pass) n.faultRunsOk++; else say(t, `FAIL ${t.name}: its ${t.fault.kind} run fails: ${f.why.join('; ')}`);
      }
    }
  } finally {
    ex.close();
  }
  let ok = true;
  for (const [set, n] of Object.entries(tally)) {
    console.log(`cadbench self-check${set === 'holdout' ? ', holdout (counts only)' : ''}: ${n.refsOk} of ${n.refs} honest attempts pass, ${n.caught} of ${n.faults} planted faults fail their own check, `
      + `${n.tightOk} of ${n.tight} min_faces tight, ${n.faultRunsOk} of ${n.faultRuns} fault runs recover, ${n.setupsOk} of ${n.setups} starts and inputs build, ${n.ungraded} tasks not gradable`
      + `, ${n.unchecked} graded with no reference to self-check`);
    ok &&= n.refsOk === n.refs && n.caught === n.faults && n.tightOk === n.tight && n.faultRunsOk === n.faultRuns && n.setupsOk === n.setups;
  }
  // a holdout's kept files are named by task, run and component number only, never by a component's name (L15 T4 C5)
  const bench = fileURLToPath(new URL('../docs/benchmarks/', import.meta.url));
  const kept = readdirSync(bench).filter((d) => d.endsWith('-records') && existsSync(join(bench, d, 'holdout'))).flatMap((d) => readdirSync(join(bench, d, 'holdout')));
  const named = kept.filter((f) => !/^holdout-\d+-r\d+(\.records\.jsonl|\.step|\.component-\d+\.step)$/.test(f)).length;
  console.log(`cadbench self-check: ${kept.length - named} of ${kept.length} kept holdout files named by task, run and component number only`);
  return ok && !named;
}

async function benchmark() {
  const { modelClient } = await import(new URL('src/services/model/modelClient.ts', CAD));
  const spendFile = fileURLToPath(new URL('spend.json', BENCH));
  const spent = () => (existsSync(spendFile) ? JSON.parse(readFileSync(spendFile, 'utf8')).usd : 0);
  const complete = modelClient({ mode: process.env.MODEL_MODE ?? 'live', recordings: fileURLToPath(new URL('src/services/agent/recordings/', CAD)), spendFile, capUsd: CAP_USD, key: process.env.DEEPSEEK_API_KEY });
  const records = outFile.replace(/\.jsonl$/, '-records');
  const t0 = Date.now(), usd0 = spent();
  for (let run = 1; run <= runs; run++) {
    let passed = 0, vis = 0, hold = 0;
    const byCategory = {}; // counts only, holdout included (L15 deciding rule)
    const held = { seconds: 0, usd: 0, interventions: 0 };
    for (const t of tasks) {
      const dir = mkdtempSync(join(tmp, 'run-')), ex = await openFreecad(dir), doc = 'part', requestId = `${t.name}-r${run}`;
      const began = Date.now(), usd = spent(), asked = approvals;
      try {
        const a = await attempt(t, ex, doc, requestId, complete);
        const g = await grade(t, { ex, doc, ...a });
        passed += g.pass; if (g.pass) t.holdout ? hold++ : vis++;
        const k = (byCategory[t.category] ??= { pass: 0, of: 0 }); k.of++; k.pass += g.pass;
        // The execution records of every operation this attempt ran, and its measured STEP (council C8).
        const keep = join(records, t.holdout ? 'holdout' : 'visible');
        mkdirSync(keep, { recursive: true });
        const rows = [`start-${requestId}`, ...a.requestIds, 'cadbench-grade'].flatMap((id) => ex.store.operationsFor(id)).map((o) => ex.store.record(o.rowId)).filter(Boolean);
        writeFileSync(join(keep, `${requestId}.records.jsonl`), rows.map((r) => JSON.stringify(r)).join('\n') + '\n');
        if (g.measured?.step) copyFileSync(g.measured.step.path, join(keep, `${requestId}.step`));
        Object.entries(g.measured?.components ?? {}).forEach(([name, m], i) => m.step && copyFileSync(m.step.path, join(keep, `${requestId}.${t.holdout ? `component-${i + 1}` : name}.step`)));
        const cost = { seconds: +((Date.now() - began) / 1000).toFixed(1), usd: +(spent() - usd).toFixed(6), interventions: approvals - asked };
        // a holdout component's name stays out of its check names (L15 T3), as everything else of the task does (council C16)
        const names = Object.keys(g.measured?.components ?? {}), anon = (key) => names.reduce((s, n, i) => (s.startsWith(`${n}.`) ? `component ${i + 1}${s.slice(n.length)}` : s), key);
        const row = t.holdout ? { task: t.name, run, pass: g.pass, checks: Object.fromEntries(Object.entries(g.checks).map(([key, v]) => [anon(key), v])) }
          : { task: t.name, category: t.category, run, pass: g.pass, checks: g.checks, answer: a.out?.kind, ...cost, records: rows.length, step_sha256: g.measured?.components ? Object.fromEntries(Object.entries(g.measured.components).map(([k, m]) => [k, m.step?.sha256 ?? null])) : g.measured?.step?.sha256 ?? null,
            why: g.why, message: a.out?.message ?? a.out?.report?.text ?? a.out?.question };
        if (t.holdout) for (const k of Object.keys(held)) held[k] += cost[k];
        appendFileSync(outFile, `${JSON.stringify(row)}\n`);
        if (!t.holdout) console.log(`${g.pass ? 'PASS' : 'FAIL'} run ${run} ${t.name}${g.why.length ? `: ${g.why.join('; ')}` : ''}`);
      } finally {
        ex.close();
        rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
      }
    }
    appendFileSync(outFile, `${JSON.stringify({ run, holdout_total: { ...held, seconds: +held.seconds.toFixed(1), usd: +held.usd.toFixed(6) } })}\n`);
    console.log(`cadbench run ${run}: ${passed} of ${tasks.length} tasks pass (visible ${vis} of ${tasks.filter((t) => !t.holdout).length}, holdout ${hold} of ${tasks.filter((t) => t.holdout).length}); `
      + `by category, holdout included: ${Object.entries(byCategory).map(([c, k]) => `${c} ${k.pass} of ${k.of}`).join(', ')}`);
  }
  console.log(`cadbench: ${runs} runs, $${(spent() - usd0).toFixed(4)} spent, ${((Date.now() - t0) / 60000).toFixed(1)} min`);
}

let code = 0;
try {
  if (selfCheck) code = (await selfCheckAll()) ? 0 : 1;
  else await benchmark();
} catch (e) {
  console.error(`cadbench: ${e?.stack ?? e}`);
  code = 1;
} finally {
  grader.close();
  rmSync(tmp, { recursive: true, force: true, maxRetries: 5 });
}
process.exit(code);
