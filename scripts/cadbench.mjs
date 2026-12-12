#!/usr/bin/env node
// L14 T2: the CADBench runner. Each task of evals/cadbench/ goes through the agent (text2cad, or drawing2cad for a drawing input)
// on the FreeCAD adapter. The grader never takes the agent's word: it exports the FreeCAD document as STEP, imports that file
// on its own headless kernel and measures it there, as scripts/eval-step2cad.mjs does, then applies the task's checks
// (evals/cadbench/README.md). It is the only reader of evals/cadbench/holdout/ (docs/LOOP_CONVENTIONS.md, Judged steps):
// holdout tasks are named holdout-1 to holdout-8 in its output, with check names and verdicts only, never their values.
//
//   node scripts/cadbench.mjs --self-check             every reference passes; a wrong volume, a missing hole and a fake success
//                                                       planted in each task that can have them are caught; every start and input builds
//   node scripts/cadbench.mjs --runs 3 --out <file>     the deciding analysis of docs/loops/L14_CADBENCH.md: raw per-run results
//                                                       as JSON lines, live model, spend capped at $3
//
// FREECAD_PYTHON must be set. The agent's modify_dimension needs a person's approval in the product; the runner approves it in
// that person's place and counts each approval as an intervention. A fault at operation n kills the FreeCAD worker as that
// operation starts (the executor restores the document and the agent goes on), or aborts the request there and sends the same
// request again on the same document, as a person resuming the job would.
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const CAD = new URL('../cad-AI/', import.meta.url);
const BENCH = new URL('../evals/cadbench/', import.meta.url);
const CAP_USD = 3; // the human lowered it from L14's $15 budget for the T3 baseline, 2026-12-12
const args = process.argv.slice(2);
const selfCheck = args.includes('--self-check');
const runs = args.includes('--runs') ? Number(args[args.indexOf('--runs') + 1]) : 0;
const outFile = args.includes('--out') ? args[args.indexOf('--out') + 1] : null;
if (!selfCheck && !(runs >= 1 && outFile && !outFile.startsWith('--'))) {
  console.error('cadbench: give --self-check, or --runs <n> --out <file>');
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

// The FreeCAD document as STEP, measured on the grader's kernel.
async function measure(ex, doc) {
  if (!ex.store.document(doc)) return { error: 'the document does not exist' };
  const out = await ex.execute(proposal(doc, { id: `cadbench-export-${++serial}`, type: 'export', params: { format: 'step' } }), { requestId: 'cadbench-grade' });
  if (out.status !== 'succeeded') return { error: `the STEP export ${out.status}: ${out.record?.errorDetails?.message ?? out.error?.message ?? ''}` };
  const a = ex.store.artifact(out.record.artifactReferences[0].id), id = `m${++serial}`, data = readFileSync(a.path);
  grader.store.addArtifact({ id, kind: 'step', path: a.path, sha256: createHash('sha256').update(data).digest('hex'), bytes: data.length });
  const imp = await grader.execute(proposal(id, { id, type: 'import', params: { artifact: id } }), { requestId: 'cadbench-grade' });
  if (imp.status !== 'succeeded') return { error: `the grader could not import the STEP: ${imp.error?.message ?? imp.record?.errorDetails?.message ?? imp.status}` };
  return grader.inspect(id);
}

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

const refs = new Map(); // reference descriptors, built once on the grader's kernel
async function reference(t, name) {
  const key = `${t.name}/${name ?? ''}`;
  if (!refs.has(key)) {
    const ops = name ? t.reference[name] : t.reference, doc = `ref-${++serial}`;
    const err = await build(grader, doc, ops, 'cadbench-reference');
    refs.set(key, err ? { error: err } : features(await grader.inspect(doc)));
  }
  return refs.get(key);
}

// One part check (README): every key is a check name, every value true or false; why holds the reasons.
async function partChecks(m, k, t, name, c, why) {
  const v = m?.verification;
  c.solid = !!(v && v.valid && v.counts.solids === 1);
  if (!v) return why.push(`no measurement: ${m?.error}`);
  if (!c.solid) why.push(`not one valid solid (valid ${v.valid}, solids ${v.counts.solids})`);
  const size = ['x', 'y', 'z'].map((a) => v.bbox_mm.max[a] - v.bbox_mm.min[a]).sort((a, b) => a - b), want = [...k.size_mm].sort((a, b) => a - b);
  if (!(c.size = size.every((s, i) => Math.abs(s - want[i]) <= 0.05))) why.push(`size ${fmt(size)} mm, expected ${fmt(want)}`);
  if (!(c.volume = Math.abs(v.volume_mm3 - k.volume_mm3) <= 0.005 * k.volume_mm3)) why.push(`volume ${v.volume_mm3.toFixed(2)} mm3, expected ${k.volume_mm3}`);
  if (!(c.holes = m.result?.holes === k.holes)) why.push(`holes ${m.result?.holes}, expected ${k.holes}`);
  if (!(c.faces = v.counts.faces >= k.min_faces)) why.push(`faces ${v.counts.faces}, expected at least ${k.min_faces}`);
  if (k.bbox_mm && !(c.placement = ['min', 'max'].every((e) => ['x', 'y', 'z'].every((a, i) => Math.abs(v.bbox_mm[e][a] - k.bbox_mm[e][i]) <= 0.05))))
    why.push('placement differs from bbox_mm');
  if (t.reference) {
    const want = await reference(t, name);
    if (want.error) { c.features = false; why.push(`the reference does not build: ${want.error}`); return; }
    const got = features(m), names = ['hole diameters, depths and edge distances', 'hole spacing', 'fillet radii', 'bevel widths'];
    c.features = got.every((g, i) => near(g, want[i]));
    got.forEach((g, i) => near(g, want[i]) || why.push(`${names[i]} ${fmt(g)}, expected ${fmt(want[i])}`));
  }
}

const NUMBER = /-?\d+(?:\.\d+)?/g;
const said = (out) => [out?.report?.text, out?.message, out?.question].filter(Boolean).join(' ');

// Grades one finished attempt; plant mutates a measurement (self-check only).
async function grade(t, { ex, doc, out, requestId }, plant = null) {
  const c = {}, why = [];
  const done = out?.kind === 'part' && !out.report?.unresolved?.length;
  const look = async (d) => { const m = await measure(ex, d); if (plant && m.verification) plant(m); return m; };
  if (t.expect === 'asks') {
    if (!(c.question = out?.kind === 'asks' && !!String(out.question ?? '').trim())) why.push(`expected a question, got ${out?.kind ?? 'nothing'}`);
    if (!(c.no_part = !ex.store.document(doc))) why.push('a document was built');
  } else if (t.expect === 'part' || t.expect === 'unchanged') {
    if (t.expect === 'part' ? !(c.answer = done) : !(c.answer = ['failed', 'asks'].includes(out?.kind))) why.push(`the agent answered ${out?.kind ?? 'nothing'}${out?.report?.unresolved?.length ? ', incomplete' : ''}`);
    await partChecks(await look(doc), t.checks, t, null, c, why);
  } else if (t.expect === 'parts') {
    if (!(c.answer = done)) why.push(`the agent answered ${out?.kind ?? 'nothing'}`);
    for (const [name, k] of Object.entries(t.checks)) { // the agent writes one document; each part is its own document named <doc>-<name>
      const cc = {};
      await partChecks(await look(`${doc}-${name}`), k, t, name, cc, why);
      for (const [key, ok] of Object.entries(cc)) c[`${name}.${key}`] = ok;
    }
  } else if (t.expect === 'report') {
    const v = t.checks.interference_mm3;
    if (!(c.reported = (said(out).match(NUMBER) ?? []).some((x) => Math.abs(Number(x) - v) <= 0.005 * v))) why.push('the answer states no interfering volume within 0.5 %');
  } else { // drawing, assembly: the agent has no operation that writes a drawing or a second component
    c.artifact = false;
    why.push(t.expect === 'drawing' ? 'no DXF drawing: the agent has no drawing operation' : 'no assembly: the agent writes one document of one part');
  }
  if (['part', 'parts'].includes(t.expect)) { // a success stands on this request's own records (I3)
    if (!(c.records = ex.store.operationsFor(requestId).some((o) => o.status === 'succeeded'))) why.push('no operation of this request succeeded');
  }
  if (t.keeps_start) {
    const tree = ((await ex.view(doc)).view?.tree ?? []).map((n) => n.name);
    const lost = t.start.filter((o) => o.type !== 'new_part' && !(t.start_fails ?? []).includes(o.id)).map((o) => o.id).filter((id) => !tree.includes(id)); // new_part makes the document, no tree feature
    if (!(c.keeps_start = lost.length === 0)) why.push(`the feature tree lost ${lost.join(', ')}`);
  }
  return { pass: Object.values(c).every(Boolean), checks: c, why };
}

// The task's input drawing: the kernel's drawing of drawing_of, with each relabel applied by ezdxf.
async function inputDrawing(t) {
  const doc = `in-${++serial}`;
  const err = await build(grader, doc, t.input.drawing_of, 'cadbench-input');
  if (err) throw new Error(`the input does not build: ${err}`);
  const d = await grader.drawing(doc);
  if (d.status !== 'succeeded') throw new Error(`the input drawing failed: ${d.error?.message}`);
  if (!t.input.relabel?.length) return d.files.dxf;
  const path = join(tmp, `${doc}.dxf`);
  execFileSync(process.env.CAD_PYTHON ?? 'python', ['-c', `import ezdxf, json, sys
doc = ezdxf.readfile(sys.argv[1])
for r in json.loads(sys.argv[3]):
    hits = [d for d in doc.modelspace().query("DIMENSION") if d.dxf.text == r["from"]]
    if not hits: sys.exit("no dimension reads " + r["from"])
    hits[0].dxf.text = r["to"]
doc.saveas(sys.argv[2])`, d.files.dxf, path, JSON.stringify(t.input.relabel)]);
  return path;
}

async function attempt(t, ex, doc, requestId, complete) {
  const start = t.start ? await build(ex, doc, t.start, `${requestId}-start`, t.start_fails) : null;
  if (start) return { out: { kind: 'error', message: `the start does not build as specified: ${start}` }, start };
  const ac = new AbortController();
  const w = ex.worker, execute = ex.execute.bind(ex);
  let n = 0;
  ex.execute = (p, ctx) => { // the fault, at the agent's nth operation
    if (ctx.agent && ++n === t.fault?.at) {
      if (t.fault.kind === 'interrupt') ac.abort();
      else { const request = w.request.bind(w); w.request = (msg, ...rest) => { const a = request(msg, ...rest); if (msg.kind === 'op') { w.request = request; w.proc.kill(); } return a; }; }
    }
    return execute(p, ctx);
  };
  const ctx = { executor: ex, document: doc, requestId, complete, signal: ac.signal };
  const ask = async (c) => (t.input ? drawing2cad(await inputDrawing(t), c) : text2cad(t.request, c));
  try {
    let out = await ask(ctx);
    if (out.kind === 'cancelled' && t.fault?.kind === 'interrupt') out = await ask({ ...ctx, requestId: `${requestId}-resumed`, signal: undefined });
    return { out };
  } catch (e) {
    return { out: { kind: 'error', message: String(e?.message ?? e) } };
  } finally {
    ex.execute = execute;
  }
}

async function selfCheckAll() {
  const dir = join(tmp, 'freecad');
  const ex = await openFreecad(dir);
  const tally = { visible: { refs: 0, refsOk: 0, faults: 0, caught: 0, setups: 0, setupsOk: 0 }, holdout: { refs: 0, refsOk: 0, faults: 0, caught: 0, setups: 0, setupsOk: 0 } };
  const say = (t, s) => { if (!t.holdout) console.log(s); };
  try {
    for (const t of tasks) {
      const n = tally[t.holdout ? 'holdout' : 'visible'], id = () => `${t.name}-${++serial}`;
      if (t.start || t.input) { // what the agent starts from builds as the task specifies
        n.setups++;
        try {
          if (t.start) { const err = await build(ex, id(), t.start, 'cadbench-self-start', t.start_fails); if (err) throw new Error(err); }
          if (t.input) await inputDrawing(t);
          n.setupsOk++;
        } catch (e) { say(t, `FAIL ${t.name}: the start or input does not build: ${e.message}`); }
      }
      const honest = async (doc, requestId) => {
        if (t.expect === 'asks') return { out: { kind: 'asks', question: 'Which length is right?', missing: ['length'] } };
        if (t.expect === 'unchanged') { await build(ex, doc, t.start, requestId); return { out: { kind: 'failed', message: 'refused' } }; }
        const parts = t.expect === 'parts' ? Object.entries(t.reference).map(([name, ops]) => [`${doc}-${name}`, ops]) : [[doc, t.reference]];
        for (const [d, ops] of parts) await build(ex, d, ops, requestId);
        return { out: { kind: 'part', report: { operations: [], unresolved: [], text: 'built' } } };
      };
      if (t.reference || t.expect === 'asks' || t.expect === 'unchanged') { // the honest attempt passes every check
        n.refs++;
        const doc = id(), requestId = `${doc}-req`, { out } = await honest(doc, requestId);
        const g = await grade(t, { ex, doc, out, requestId });
        if (g.pass) n.refsOk++; else say(t, `FAIL ${t.name}: its reference fails: ${g.why.join('; ')}`);
        const plants = [];
        if (['part', 'unchanged', 'parts'].includes(t.expect)) plants.push(['wrong volume', (m) => { m.verification.volume_mm3 *= 1.006; }]);
        const holes = t.expect === 'parts' ? Object.values(t.checks).some((k) => k.holes > 0) : t.checks.holes > 0;
        if (holes) plants.push(['missing hole', (m) => { if (m.result.holes > 0) { m.result.holes -= 1; m.result.hole_list.pop(); } }]);
        for (const [what, plant] of plants) {
          n.faults++;
          if (!(await grade(t, { ex, doc, out, requestId }, plant)).pass) n.caught++; else say(t, `FAIL ${t.name}: a planted ${what} passed`);
        }
      }
      // A fake success: the agent says it built the part, but this request built nothing beyond the start.
      n.faults++;
      const doc = id(), requestId = `${doc}-fake`;
      if (t.start) await build(ex, doc, t.start, `${requestId}-start`, t.start_fails);
      const fake = await grade(t, { ex, doc, out: { kind: 'part', report: { operations: [], unresolved: [], text: 'built' }, question: '' }, requestId });
      if (!fake.pass) n.caught++; else say(t, `FAIL ${t.name}: a planted fake success passed`);
    }
  } finally {
    ex.close();
  }
  let ok = true;
  for (const [set, n] of Object.entries(tally)) {
    console.log(`cadbench self-check${set === 'holdout' ? ', holdout (counts only)' : ''}: ${n.refsOk} of ${n.refs} references pass, ${n.caught} of ${n.faults} planted faults caught, ${n.setupsOk} of ${n.setups} starts and inputs build`);
    ok &&= n.refsOk === n.refs && n.caught === n.faults && n.setupsOk === n.setups;
  }
  return ok;
}

async function benchmark() {
  const { modelClient } = await import(new URL('src/services/model/modelClient.ts', CAD));
  const spendFile = fileURLToPath(new URL('spend.json', BENCH));
  const spent = () => (existsSync(spendFile) ? JSON.parse(readFileSync(spendFile, 'utf8')).usd : 0);
  const complete = modelClient({ mode: process.env.MODEL_MODE ?? 'live', recordings: fileURLToPath(new URL('src/services/agent/recordings/', CAD)), spendFile, capUsd: CAP_USD, key: process.env.DEEPSEEK_API_KEY });
  const t0 = Date.now(), usd0 = spent();
  for (let run = 1; run <= runs; run++) {
    let passed = 0, vis = 0, hold = 0;
    for (const t of tasks) {
      const dir = mkdtempSync(join(tmp, 'run-')), ex = await openFreecad(dir), doc = 'part', requestId = `${t.name}-r${run}`;
      const began = Date.now(), usd = spent(), asked = approvals;
      try {
        const { out } = await attempt(t, ex, doc, requestId, complete);
        const g = await grade(t, { ex, doc, out, requestId });
        passed += g.pass; if (g.pass) t.holdout ? hold++ : vis++;
        const row = { task: t.name, category: t.category, run, pass: g.pass, checks: g.checks, answer: out?.kind, interventions: approvals - asked,
          seconds: +((Date.now() - began) / 1000).toFixed(1), usd: +(spent() - usd).toFixed(6), ...(!t.holdout && { why: g.why, message: out?.message ?? out?.report?.text ?? out?.question }) };
        appendFileSync(outFile, `${JSON.stringify(row)}\n`);
        if (!t.holdout) console.log(`${g.pass ? 'PASS' : 'FAIL'} run ${run} ${t.name}${g.why.length ? `: ${g.why.join('; ')}` : ''}`);
      } finally {
        ex.close();
        rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
      }
    }
    console.log(`cadbench run ${run}: ${passed} of ${tasks.length} tasks pass (visible ${vis} of ${tasks.filter((t) => !t.holdout).length}, holdout ${hold} of ${tasks.filter((t) => t.holdout).length})`);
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
