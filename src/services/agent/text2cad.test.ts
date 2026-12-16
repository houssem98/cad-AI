import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { Executor } from '../cad/executor';
import { modelClient, type Complete } from '../model/modelClient';
import { ASSEMBLY_SPEC_PROMPT, extractAssemblySpec } from './spec';
import { text2cad } from './text2cad';

// Responses were recorded once from the live model (MODEL_RECORD=1 with DEEPSEEK_API_KEY set); the gate only replays them.
const DIR = fileURLToPath(new URL('./recordings/', import.meta.url));
const model = modelClient({ mode: process.env.MODEL_RECORD ? 'record' : 'replay', recordings: DIR, spendFile: `${DIR}spend.json`, capUsd: 3, key: process.env.DEEPSEEK_API_KEY });
const texts: string[] = [];
const complete: Complete = async (r) => { const out = await model(r); if (out.text) texts.push(out.text); return out; };

let ex: Executor;
afterEach(() => { ex?.close(); texts.length = 0; });
const open = (workerArgs: string[]) => {
  const dir = mkdtempSync(join(tmpdir(), 'text2cad-'));
  return Executor.open({ dbPath: join(dir, 'cad.db'), dataDir: dir, workerArgs });
};

// A scripted model, not a recording: these check the agent's own rules, whatever a model says.
const plateSpec = (assumptions: string[]) => JSON.stringify({ part: 'plate', missing: [], assumptions, envelope: { values: [100, 60, 5], unit: 'mm' },
  dimensions: [{ name: 'length', value: 100, unit: 'mm' }, { name: 'width', value: 60, unit: 'mm' }, { name: 'thickness', value: 5, unit: 'mm' }] });
function scripted(spec: string, width: number): Complete {
  const turns = [['new_part', '{"id":"p","params":{"name":"plate"}}'], ['sketch_rectangle', `{"id":"s","params":{"plane":"top","width":{"value":${width},"unit":"mm"},"height":{"value":60,"unit":"mm"}}}`],
    ['extrude', '{"id":"x","params":{"sketch":"s","depth":{"value":5,"unit":"mm"}}}']];
  let n = 0;
  return async (r) => {
    const usage = { prompt_tokens: 0, completion_tokens: 0 };
    if (r.json) return { text: spec, toolCalls: [], usage };
    const t = turns[n++];
    return t ? { text: '', toolCalls: [{ id: `t${n}`, name: t[0], arguments: t[1] }], usage } : { text: 'The plate is done.', toolCalls: [], usage };
  };
}

describe('the agent checks the part against the request', { timeout: 180000 }, () => {
  it('fails a part whose size differs from the overall size the request states (council C4)', async () => {
    ex = await open(['--adapter', 'kernel']);
    const out = await text2cad('Plate 100 mm by 60 mm by 5 mm.', { executor: ex, document: 'plate', requestId: 'r3', complete: scripted(plateSpec([]), 50) });
    expect(out.kind).toBe('failed');
    if (out.kind === 'failed') expect(out.message).toMatch(/kernel's last objection: the part measures 5 × 50 × 60 mm, but the request's overall size is 5 × 60 × 100 mm/);
  });

  it('reports the conventions it assumed with the part (council C8)', async () => {
    ex = await open(['--adapter', 'kernel']);
    const out = await text2cad('Plate 100 mm by 60 mm by 5 mm.', { executor: ex, document: 'plate', requestId: 'r4', complete: scripted(plateSpec(['edges are sharp']), 100) });
    expect(out.kind).toBe('part');
    if (out.kind === 'part') expect(out.report.text).toContain('Assumed: edges are sharp.');
  });
});

describe('a part with a requested operation that never succeeded is incomplete (T8 finding)', { timeout: 180000 }, () => {
  const usage = { prompt_tokens: 0, completion_tokens: 0 };
  const spec = JSON.stringify({ part: 'plate', missing: [], assumptions: [], envelope: null, dimensions: [{ name: 'side', value: 100, unit: 'mm' }] });
  const run = (holes: string[]): Complete => {
    const turns = [['new_part', '{"id":"p","params":{"name":"plate"}}'], ['sketch_rectangle', '{"id":"s","params":{"plane":"top","width":{"value":100,"unit":"mm"},"height":{"value":60,"unit":"mm"}}}'],
      ['extrude', '{"id":"x","params":{"sketch":"s","depth":{"value":5,"unit":"mm"}}}'], ...holes.map((h) => ['hole', h])];
    let n = 0;
    return async (r) => (r.json ? { text: spec, toolCalls: [], usage }
      : n < turns.length ? { text: '', toolCalls: [{ id: `t${n}`, name: turns[n][0], arguments: turns[n++][1] }], usage } : { text: 'Done.', toolCalls: [], usage });
  };
  const hole = (id: string, x: number, diameter: number | string = 5) => `{"id":"${id}","params":{"diameter":{"value":${diameter},"unit":"mm"},"through_all":true,"positions":[{"x":{"value":${x},"unit":"mm"},"y":{"value":0,"unit":"mm"}}]}}`;

  it('reports a hole the kernel refused and the model never built', async () => {
    ex = await open(['--adapter', 'kernel']);
    const out = await text2cad('Plate 100 mm by 60 mm by 5 mm.', { executor: ex, document: 'plate', requestId: 'r5', complete: run([hole('h1', 0), hole('h2', 300)]) });
    expect(out.kind).toBe('part');
    if (out.kind !== 'part') return;
    expect(out.report.unresolved.map((u) => u.type)).toEqual(['hole']);
    expect(out.report.text).toMatch(/Incomplete: 1 requested operation failed and was not redone: hole: hole at \(300, 0\) removed no material/);
  });

  it('does not count a call the schema refused once the model fixed it', async () => {
    ex = await open(['--adapter', 'kernel']);
    const out = await text2cad('Plate 100 mm by 60 mm by 5 mm.', { executor: ex, document: 'plate', requestId: 'r6', complete: run([hole('h1', 0, '"five"'), hole('h2', 0)]) });
    expect(out.kind).toBe('part');
    if (out.kind === 'part') expect(out.report.unresolved).toEqual([]);
  });
});

describe('verify and recover on recorded responses', { timeout: 180000 }, () => {
  it('stops after two replans when the kernel keeps failing, and reports only what the records hold', async () => {
    ex = await open(['--adapter', 'double', '--fail', 'extrude']);
    const out = await text2cad('Plate 100 mm by 60 mm by 5 mm.', { executor: ex, document: 'plate', requestId: 'r1', complete });
    expect(out.kind).toBe('failed');
    if (out.kind !== 'failed') return;
    const extrudes = out.report.operations.filter((o) => o.type === 'extrude');
    expect(extrudes.length).toBeGreaterThan(0);
    expect(extrudes.every((o) => o.status === 'failed' && o.error === 'double: extrude failed on purpose')).toBe(true);
    expect(out.report.operations.filter((o) => o.status !== 'succeeded')).toHaveLength(3); // the failure and its two replans
    expect(out.report.text).toMatch(/^Failed/);
    expect(out.report.text).not.toMatch(/succeeded|built|created|complete/i);
    for (const t of texts) expect(out.report.text).not.toContain(t);
  });

  it('reports a built part from the kernel inspection in its records', async () => {
    ex = await open(['--adapter', 'kernel']);
    const out = await text2cad('Plate 100 mm by 60 mm by 5 mm.', { executor: ex, document: 'plate', requestId: 'r2', complete });
    expect(out.kind, JSON.stringify(out)).toBe('part');
    if (out.kind !== 'part') return;
    expect(out.report.inspection.valid).toBe(true);
    expect(out.report.inspection.volume_mm3).toBeCloseTo(30000, 3);
    expect(out.report.text).toContain('30000');
    for (const t of texts) expect(out.report.text).not.toContain(t);
  });
});

// L15 T3: an assembly request on a scripted model: its own tools, each part in its own document, and a "done" that waits for
// the interference the request asks about.
describe('the agent builds an assembly request', { timeout: 180000 }, () => {
  const mm = (v: number) => ({ value: v, unit: 'mm' });
  const at = (z: number) => ({ x: mm(0), y: mm(0), z: mm(z) });
  const BLOCK_PIN = 'Make an assembly of two parts named block and pin. The block is 50 mm by 50 mm by 20 mm, centred on the Z axis, from z = 0 to z = 20 mm. The pin is a solid 10 mm diameter cylinder 30 mm long on the Z axis, from z = 10 mm to z = 40 mm. Check the two parts for interference and report the interfering volume in cubic millimetres.';
  const call = (name: string, document: string, id: string, params: object) => [name, JSON.stringify({ id, document, params })];
  const parts = [
    call('new_part', 'block', 'b1', { name: 'block' }), call('sketch_rectangle', 'block', 'b2', { plane: 'top', width: mm(50), height: mm(50) }), call('extrude', 'block', 'b3', { sketch: 'b2', depth: mm(20) }),
    call('new_part', 'pin', 'p1', { name: 'pin' }), call('sketch_circle', 'pin', 'p2', { plane: 'top', diameter: mm(10) }), call('extrude', 'pin', 'p3', { sketch: 'p2', depth: mm(30) }),
    call('new_assembly', 'assembly', 'a1', { name: 'block and pin' }), call('add_component', 'assembly', 'a2', { name: 'block', part: 'block', position: at(0) }),
    call('add_component', 'assembly', 'a3', { name: 'pin', part: 'pin', position: at(10) })];
  // the spec a model reads from BLOCK_PIN (L15 T4 C1)
  const SPEC = JSON.stringify({ missing: [], parts: [{ name: 'block', envelope: { values: [50, 50, 20], unit: 'mm' }, z: { from: 0, to: 20, unit: 'mm' } },
    { name: 'pin', envelope: { values: [10, 10, 30], unit: 'mm' }, z: { from: 10, to: 40, unit: 'mm' } }] });
  const script = (turns: string[][], seen: any[], spec: string | string[] = SPEC): Complete => {
    const specs = [spec].flat();
    let n = 0;
    return async (r) => {
      seen.push(r);
      const usage = { prompt_tokens: 0, completion_tokens: 0 };
      if (r.json) return { text: specs.length > 1 ? specs.shift()! : specs[0], toolCalls: [], usage };
      const t = turns[n++];
      return t ? { text: '', toolCalls: [{ id: `t${n}`, name: t[0], arguments: t[1] }], usage } : { text: 'Done.', toolCalls: [], usage };
    };
  };

  it('builds each part in its own document, places them, and reports the interference the application measured', async () => {
    ex = await open(['--adapter', 'kernel']);
    const seen: any[] = [];
    const out = await text2cad(BLOCK_PIN, { executor: ex, document: 'job', requestId: 'r1', complete: script([...parts, call('check_interference', 'assembly', 'a4', {})], seen) });
    expect(out.kind, JSON.stringify(out)).toBe('assembly');
    expect(seen.filter((r) => r.json).map((r) => r.messages[0].content)).toEqual([ASSEMBLY_SPEC_PROMPT]); // the assembly's spec, not a part's (L15 T4 C1)
    const first = seen.find((r) => r.tools);
    expect(first.tools.map((t: any) => t.function.name)).toEqual(expect.arrayContaining(['new_assembly', 'add_component', 'check_interference']));
    expect(first.tools.every((t: any) => t.function.parameters.required.includes('document'))).toBe(true);
    if (out.kind === 'assembly') expect(out.report.text).toMatch(/the kernel measures an assembly of 2 valid solids\. the kernel measures 785\.398 mm3 of interference\./);
    expect(['job-block', 'job-pin', 'job'].map((d) => ex.store.document(d)?.kind)).toEqual(['part', 'part', 'assembly']);
  });

  it('fails a done before the interference the request asks about is measured, and asks for a unit before any call', async () => {
    ex = await open(['--adapter', 'kernel']);
    const out = await text2cad(BLOCK_PIN, { executor: ex, document: 'job', requestId: 'r1', complete: script(parts, []) });
    expect(out.kind, JSON.stringify(out)).toBe('failed');
    if (out.kind === 'failed') expect(out.message).toMatch(/no check_interference has run on the assembly since its last component/);
    const never: Complete = async () => { throw new Error('the model was called'); };
    expect((await text2cad('Make an assembly of a 20 mm rod 100 long and a ring.', { executor: ex, document: 'other', requestId: 'r2', complete: never })).kind).toBe('asks');
  });

  // L15 T4 council: C2 the size and height the request states, C3 only the request's own assembly, C7 the words that route.
  it('fails an assembly built in inches for a request in millimetres (C2)', async () => {
    ex = await open(['--adapter', 'kernel']);
    const inch = parts.map(([name, args]) => [name, args.replace(/"unit":"mm"/g, '"unit":"in"')]);
    const out = await text2cad(BLOCK_PIN, { executor: ex, document: 'job', requestId: 'r1', complete: script([...inch, call('check_interference', 'assembly', 'a4', {})], []) });
    expect(out.kind, JSON.stringify(out)).toBe('failed');
    if (out.kind === 'failed') expect(out.message).toMatch(/block measures 508 × 1270 × 1270 mm, but the request's size is 20 × 50 × 50 mm/);
  });

  it('takes the interference of the request\'s own assembly only, not of a spare one (C3)', async () => {
    ex = await open(['--adapter', 'kernel']);
    const spare = [call('new_assembly', 'spare', 's1', { name: 'spare' }), call('add_component', 'spare', 's2', { name: 'block', part: 'block', position: at(0) }),
      call('add_component', 'spare', 's3', { name: 'pin', part: 'pin', position: at(100) }), call('check_interference', 'spare', 's4', {})];
    const out = await text2cad(BLOCK_PIN, { executor: ex, document: 'job', requestId: 'r1', complete: script([...parts, ...spare], []) });
    expect(out.kind, JSON.stringify(out)).toBe('failed');
    if (out.kind === 'failed') expect(out.message).toMatch(/no check_interference has run on the assembly since its last component/);
  });

  it('routes a request to assemble parts to the assembly tools, and builds a part that only mentions an assembly as a part (C7)', async () => {
    ex = await open(['--adapter', 'kernel']);
    const seen: any[] = [];
    await text2cad('Assemble a 10 mm cube and a 20 mm cube.', { executor: ex, document: 'a', requestId: 'r1', complete: script([], seen,
      JSON.stringify({ missing: [], parts: [{ name: 'small', envelope: null, z: null }, { name: 'big', envelope: null, z: null }] })) });
    expect(seen[1].tools.map((t: any) => t.function.name)).toContain('add_component');
    const one: any[] = [];
    await text2cad('A mounting plate 40 mm by 20 mm by 5 mm for the motor assembly.', { executor: ex, document: 'b', requestId: 'r2', complete: script([], one,
      [JSON.stringify({ missing: [], parts: [{ name: 'mounting plate', envelope: { values: [40, 20, 5], unit: 'mm' }, z: null }] }), plateSpec([])]) });
    expect(one.filter((r) => r.json).map((r) => r.messages[0].content)).toEqual([ASSEMBLY_SPEC_PROMPT, expect.stringContaining('request for one mechanical part')]);
    expect(one.at(-1).tools.map((t: any) => t.function.name)).not.toContain('add_component');
  });
});

// L15 T4 C1, on responses recorded once from the live model: a missing or contradictory dimension in an assembly request is asked for.
describe('the assembly spec on recorded responses', () => {
  it('asks for the sizes an assembly request leaves out, and for both sides of a contradiction, and lists one part as one', async () => {
    const missing = await extractAssemblySpec('Make an assembly of a block and a pin through it.', complete);
    expect(missing.kind, JSON.stringify(missing)).toBe('asks');
    const contra = await extractAssemblySpec('Make an assembly of two parts named block and pin. The block is 50 mm by 50 mm by 20 mm. The pin is a 10 mm diameter cylinder 30 mm long, and the pin is 12 mm in diameter.', complete);
    expect(contra.kind, JSON.stringify(contra)).toBe('asks');
    if (contra.kind === 'asks') expect(contra.question).toMatch(/10[\s\S]*12|12[\s\S]*10/);
    const one = await extractAssemblySpec('A mounting plate 40 mm by 20 mm by 5 mm for the motor assembly.', complete);
    expect(one.kind === 'assembly' && one.parts.length, JSON.stringify(one)).toBe(1);
  });
});
