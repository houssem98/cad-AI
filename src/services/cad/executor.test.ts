import { createHash } from 'node:crypto';
import { appendFileSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { CadWorker } from './cadWorker';
import { Executor, type ExecutorOptions } from './executor';

const mm = (value: number) => ({ value, unit: 'mm' });
const op = (id: string, type: string, params: object) => ({
  id, target: { document: 'doc-1' }, type, params, preconditions: [], status: 'pending', result: null, verification: null, error: null,
});
const on = (document: string, o: object) => ({ ...o, target: { document } });
const PART = [op('p1', 'new_part', { name: 'plate' }), op('s1', 'sketch_rectangle', { plane: 'top', width: mm(40), height: mm(20) })];
const EXTRUDE = op('e1', 'extrude', { sketch: 's1', depth: mm(10) });
const MODIFY = op('m1', 'modify_dimension', { parameter: 'e1.depth', value: mm(12) });
const KERNEL = ['--adapter', 'kernel'];

let opened: Executor[] = [];
afterEach(() => { opened.forEach((e) => e.close()); opened = []; });

async function start(workerArgs: string[] = [], deadlineMs = 5000, dir = mkdtempSync(join(tmpdir(), 'cad-exec-')), approve?: ExecutorOptions['approve']) {
  const ex = await Executor.open({ dbPath: join(dir, 'cad.db'), dataDir: dir, workerArgs, approve, deadlineMs: (t) => (t === 'extrude' ? deadlineMs : 5000) });
  opened.push(ex);
  for (const p of PART) expect((await ex.execute(p, { requestId: 'r1' })).status).toBe('succeeded');
  return { ex, dir };
}

const features = async (ex: Executor) => (await ex.inspect('doc-1')).result.features;

describe('executor', { timeout: 30000 }, () => {
  it('refuses invalid parameters before the kernel is called, with a record', async () => {
    const { ex } = await start();
    const before = (await ex.health()).ops;
    const out = await ex.execute(op('e1', 'extrude', { sketch: 's1', depth: mm(0) }), { requestId: 'r1' });
    expect(out.status).toBe('failed');
    expect(out.record.errorDetails.code).toBe('validation_failed');
    expect(out.record.requestedOperation.id).toBe('e1');
    expect(out.record.cadCommand).toBeNull();
    expect((await ex.health()).ops).toBe(before);
  });

  it('refuses an operation type script', async () => {
    const { ex } = await start();
    const before = (await ex.health()).ops;
    const out = await ex.execute(op('x1', 'script', { code: 'print(1)' }), { requestId: 'r1' });
    expect(out.record.errorDetails.code).toBe('validation_failed');
    expect((await ex.health()).ops).toBe(before);
  });

  it('times out a hung operation, records it and restores the checkpoint', async () => {
    const { ex } = await start(['--hang', 'extrude'], 300);
    const pre = await ex.inspect('doc-1');
    const out = await ex.execute(EXTRUDE, { requestId: 'r1' });
    expect(out.status).toBe('failed');
    expect(out.record.errorDetails.code).toBe('timeout');
    expect(out.record.targetDocument).toMatchObject({ revisionBefore: 2, revisionAfter: 2 });
    expect(out.record.validationResult.restore.result.features).toEqual(['p1', 's1']);
    expect(out.record.validationResult.restore).toEqual(pre);
    expect(out.record.cadCommand).toEqual({ call: 'create_feature', params: { sketch: 's1', depth: mm(10) } });
    expect(await features(ex)).toEqual(['p1', 's1']);
  });

  it('times out an operation whose inspection hangs, records it and restores the checkpoint', async () => {
    const { ex } = await start(['--hang-inspect', 'extrude'], 300);
    const out = await ex.execute(EXTRUDE, { requestId: 'r1' });
    expect(out.status).toBe('failed');
    expect(out.record.errorDetails.code).toBe('timeout');
    expect(out.record.targetDocument).toMatchObject({ revisionBefore: 2, revisionAfter: 2 });
    expect(await features(ex)).toEqual(['p1', 's1']);
  });

  it('cancels a running operation, records it and restores the checkpoint', async () => {
    const { ex } = await start(['--hang', 'extrude']);
    const pre = await ex.inspect('doc-1');
    const abort = new AbortController();
    setTimeout(() => abort.abort(), 200);
    const out = await ex.execute(EXTRUDE, { requestId: 'r1', signal: abort.signal });
    expect(out.status).toBe('cancelled');
    expect(out.record.errorDetails.code).toBe('cancelled');
    expect(out.record.targetDocument).toMatchObject({ revisionBefore: 2, revisionAfter: 2 });
    expect(out.record.validationResult.restore).toEqual(pre);
    expect(out.record.cadCommand).not.toBeNull();
    expect(await features(ex)).toEqual(['p1', 's1']);
  });

  it('records a failed operation with its error and restores the checkpoint', async () => {
    const { ex } = await start(['--fail', 'extrude']);
    const out = await ex.execute(EXTRUDE, { requestId: 'r1' });
    expect(out.status).toBe('failed');
    expect(out.record.errorDetails.code).toBe('kernel_error');
    expect(out.record.errorDetails.message).toContain('on purpose');
    expect(await features(ex)).toEqual(['p1', 's1']);
  });

  it('names its adapter on a record refused before any operation ran (L12 T6 C5)', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'cad-exec-'));
    const ex = await Executor.open({ dbPath: join(dir, 'cad.db'), dataDir: dir });
    opened.push(ex);
    const out = await ex.execute({ ...PART[0], params: {} }, { requestId: 'r1' });
    expect(out.record.errorDetails.code).toBe('validation_failed');
    expect(out.record.executionResult.engine).toEqual({ adapter: 'test-double', version: '1', cadVersion: 'none' });
  });

  it('restores and records an operation left running when the server stopped', async () => {
    const { ex, dir } = await start();
    ex.store.insertOperation({ rowId: 'crash-1', opId: 'e1', docId: 'doc-1' }, 'r1', EXTRUDE);
    ex.store.setStatus('crash-1', 'running', { call: 'extrude', params: { depth: 10 } });
    ex.close();
    const again = await Executor.open({ dbPath: join(dir, 'cad.db'), dataDir: dir });
    opened.push(again);
    const rec = again.store.record('crash-1');
    expect(rec.status).toBe('failed');
    expect(rec.errorDetails.code).toBe('worker_crashed');
    expect(rec.cadCommand).toEqual({ call: 'extrude', params: { depth: 10 } }); // council D17: the command sent is kept
    expect(rec.executionResult.engine).toEqual({ adapter: 'test-double', version: '1', cadVersion: 'none' }); // L12 T6 C5
    expect(await features(again)).toEqual(['p1', 's1']);
  });

  it('records operations left pending or awaiting approval when the server stopped', async () => {
    const { ex, dir } = await start();
    for (const [id, status] of [['left-1', 'pending'], ['left-2', 'awaiting_approval']]) {
      ex.store.insertOperation({ rowId: id, opId: id, docId: 'doc-1' }, 'r1', EXTRUDE);
      ex.store.setStatus(id, status);
    }
    ex.close();
    const again = await Executor.open({ dbPath: join(dir, 'cad.db'), dataDir: dir });
    opened.push(again);
    for (const id of ['left-1', 'left-2']) {
      const rec = again.store.record(id);
      expect(rec.status).toBe('cancelled');
      expect(rec.errorDetails.code).toBe('cancelled');
    }
  });

  it('records an operation whose worker had stopped while idle, then keeps working', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'cad-exec-'));
    const ex = await Executor.open({ dbPath: join(dir, 'cad.db'), dataDir: dir });
    opened.push(ex);
    const proc = (ex as any).worker.proc;
    await new Promise((done) => { proc.once('exit', done); proc.kill(); });
    const out = await ex.execute(PART[0], { requestId: 'r1' });
    expect(out.status).toBe('failed');
    expect(out.record.errorDetails.code).toBe('worker_crashed');
    expect((await ex.execute(PART[0], { requestId: 'r1' })).status).toBe('succeeded');
  });

  it('names how a worker killed while it held an operation exited, in the record (council K2)', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'cad-exec-'));
    const ex = await Executor.open({ dbPath: join(dir, 'cad.db'), dataDir: dir, workerArgs: ['--hang', 'new_part'] });
    opened.push(ex);
    const w = (ex as any).worker;
    const request = w.request.bind(w);
    w.request = (msg: any, ...rest: any[]) => {
      const answer = request(msg, ...rest);
      if (msg.kind === 'op') { w.request = request; w.proc.kill(); } // the operation is written, then its worker dies
      return answer;
    };
    const out = await ex.execute(PART[0], { requestId: 'r1' });
    expect(out.record.errorDetails.code).toBe('worker_crashed');
    expect(out.record.errorDetails.message).toMatch(/^the worker exited/);
  });

  it('marks a document unknown when its checkpoint cannot be loaded, and keeps every other document (council C4)', async () => {
    const { ex } = await start(['--fail', 'extrude']);
    expect((await ex.execute(on('doc-2', PART[0]), { requestId: 'r1' })).status).toBe('succeeded');
    writeFileSync(ex.store.document('doc-1')!.checkpoint as string, 'not a checkpoint');
    expect((await ex.execute(EXTRUDE, { requestId: 'r1' })).status).toBe('failed');
    expect(ex.store.document('doc-1')?.state).toBe('unknown');
    expect((await ex.inspect('doc-2')).result.features).toEqual(['p1']);
  });

  it("does not count the worker's start against a request's deadline, so a slow start cannot time out every reload (L13 T5)", async () => {
    const worker = new CadWorker(['--slow-start', '2']);
    try {
      expect((await worker.request({ kind: 'health' }, 1000)).ok).toBe(true);
    } finally {
      worker.close();
    }
  });

  it('brings a document marked unknown back once its checkpoint loads again (L13 T5)', async () => {
    const { ex, dir } = await start(['--fail', 'extrude']);
    const checkpoint = ex.store.document('doc-1')!.checkpoint as string;
    const good = readFileSync(checkpoint);
    writeFileSync(checkpoint, 'not a checkpoint');
    expect((await ex.execute(EXTRUDE, { requestId: 'r1' })).status).toBe('failed');
    expect(ex.store.document('doc-1')?.state).toBe('unknown');
    writeFileSync(checkpoint, good);
    ex.close();
    const again = await Executor.open({ dbPath: join(dir, 'cad.db'), dataDir: dir });
    opened.push(again);
    expect(again.store.document('doc-1')?.state).toBe('ok');
    expect((await again.execute(op('c1', 'sketch_circle', { plane: 'top', diameter: mm(5) }), { requestId: 'r2' })).status).toBe('succeeded');
  });

  it('runs concurrent requests one at a time, each with its record', async () => {
    const { ex } = await start();
    const outs = await Promise.all([1, 2, 3].map((n) => ex.execute(op(`c${n}`, 'sketch_circle', { plane: 'top', diameter: mm(n) }), { requestId: 'r1' })));
    expect(outs.map((o) => o.status)).toEqual(['succeeded', 'succeeded', 'succeeded']);
    expect(outs.map((o) => o.record.targetDocument.revisionAfter)).toEqual([3, 4, 5]);
  });

  it('ends an operation storage_error when its record cannot be written, and refuses the next', async () => {
    const { ex } = await start();
    ex.store.commit = () => { throw new Error('disk full'); };
    const out = await ex.execute(op('c1', 'sketch_circle', { plane: 'top', diameter: mm(1) }), { requestId: 'r1' });
    expect(out).toMatchObject({ status: 'failed', record: null, error: { code: 'storage_error' } });
    const next = await ex.execute(op('c2', 'sketch_circle', { plane: 'top', diameter: mm(2) }), { requestId: 'r1' });
    expect(next).toMatchObject({ status: 'failed', record: null, error: { code: 'storage_error' } });
  });

  it('denies a consequential operation when nobody approves it', async () => {
    const { ex } = await start();
    const out = await ex.execute(MODIFY, { requestId: 'r1' });
    expect(out.status).toBe('cancelled');
    expect(out.record.errorDetails.code).toBe('approval_denied');
    expect(out.record.approval).toEqual({ required: true, decision: 'denied' });
  });

  it('runs a consequential operation only when approved, and records any other answer as denied', async () => {
    const answers = [async () => undefined, async () => 'maybe', async () => { throw new Error('ui closed'); }] as unknown as Array<ExecutorOptions['approve']>;
    for (const approve of answers) {
      const { ex } = await start([], 5000, undefined, approve);
      const out = await ex.execute(MODIFY, { requestId: 'r1' });
      expect(out.status).toBe('cancelled');
      expect(out.record.errorDetails.code).toBe('approval_denied');
      expect(out.record.approval).toEqual({ required: true, decision: 'denied' });
    }
    const { ex } = await start([], 5000, undefined, async () => 'approved');
    const out = await ex.execute(MODIFY, { requestId: 'r1' });
    expect(out.status).toBe('succeeded');
    expect(out.record.approval).toEqual({ required: true, decision: 'approved' });
  });

  it('refuses an operation its tool is not permitted, before the kernel is called, and logs every operation (L8 T3)', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'cad-exec-'));
    const ex = await Executor.open({ dbPath: join(dir, 'cad.db'), dataDir: dir, permissions: { extrude: 'deny', ['__proto__' as string]: 'allow' } });
    opened.push(ex);
    for (const p of PART) expect((await ex.execute(p, { requestId: 'r1' })).status).toBe('succeeded');
    const before = (await ex.health()).ops;
    const out = await ex.execute(EXTRUDE, { requestId: 'r1' });
    expect(out.status).toBe('failed');
    expect(out.record.errorDetails.code).toBe('permission_denied');
    expect(out.record.cadCommand).toBeNull();
    expect((await ex.health()).ops).toBe(before);
    const lines = readFileSync(join(dir, 'operations.log'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
    expect(lines.map((l) => [l.op, l.status, l.error])).toEqual([['p1', 'succeeded', null], ['s1', 'succeeded', null], ['e1', 'failed', 'permission_denied']]);
    expect(lines[2]).toMatchObject({ event: 'operation', operation: out.operationId, document: 'doc-1' });
    expect((await ex.execute(MODIFY, { requestId: 'r1' })).record.approval).toEqual({ required: true, decision: 'denied' });
  });

  it('asks before a consequential operation even when its level is allow, so a level can only deny it (council X10)', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'cad-exec-'));
    const ex = await Executor.open({ dbPath: join(dir, 'cad.db'), dataDir: dir, permissions: { modify_dimension: 'allow' } });
    opened.push(ex);
    for (const p of PART) await ex.execute(p, { requestId: 'r1' });
    const out = await ex.execute(MODIFY, { requestId: 'r1' });
    expect(out.record.approval).toEqual({ required: true, decision: 'denied' });
    expect(out.record.errorDetails.code).toBe('approval_denied');
  });

  it("checks a modify_dimension value by the changed field's own rule: a width stays above 0, a sketch offset may be 0 (L13 T2)", async () => {
    const { ex } = await start([], 5000, undefined, async () => 'approved');
    expect((await ex.execute(op('s2', 'sketch_rectangle', { plane: 'top', offset: mm(6), width: mm(5), height: mm(5) }), { requestId: 'r1' })).status).toBe('succeeded');
    const width = await ex.execute(op('m0', 'modify_dimension', { parameter: 's1.width', value: mm(0) }), { requestId: 'r1' });
    expect(width.record.errorDetails.code).toBe('validation_failed');
    expect(width.record.validationResult.schema).toEqual([{ path: '/params/value/value', message: 'must be greater than 0' }]);
    const offset = await ex.execute(op('m1', 'modify_dimension', { parameter: 's2.offset', value: mm(0) }), { requestId: 'r1' });
    expect(offset.record.validationResult.schema).toEqual([]);
    expect(offset.record.errorDetails?.code).not.toBe('validation_failed');
  });

  it('returns the committed record when the operation log cannot be written, then refuses further operations (council X6)', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'cad-exec-'));
    mkdirSync(join(dir, 'operations.log')); // a folder where the log file should be
    const ex = await Executor.open({ dbPath: join(dir, 'cad.db'), dataDir: dir });
    opened.push(ex);
    const out = await ex.execute(PART[0], { requestId: 'r1' });
    expect(out.status).toBe('succeeded');
    expect(ex.store.record(out.operationId).status).toBe('succeeded');
    const next = await ex.execute(PART[1], { requestId: 'r1' });
    expect(next.error?.code).toBe('storage_error');
  });

  it('writes only error codes the operation schema lists (council X11)', () => {
    const schema = JSON.parse(readFileSync(new URL('../../../schema/cad-operation.schema.json', import.meta.url), 'utf8'));
    const codes = JSON.stringify(schema).match(/"code":\{"enum":\[([^\]]*)\]/)![1].split(',').map((c: string) => JSON.parse(c));
    const written = [...readFileSync(new URL('./executor.ts', import.meta.url), 'utf8').matchAll(/code: '([a-z_]+)'/g)].map((m) => m[1]);
    expect(written).toContain('permission_denied');
    expect(written.filter((c) => !codes.includes(c))).toEqual([]);
  });

  it('records a missing Python as a crashed worker instead of crashing the server (council X3)', async () => {
    const saved = process.env.CAD_PYTHON;
    process.env.CAD_PYTHON = join(tmpdir(), 'no-such-python.exe');
    try {
      const dir = mkdtempSync(join(tmpdir(), 'cad-exec-'));
      const ex = await Executor.open({ dbPath: join(dir, 'cad.db'), dataDir: dir });
      opened.push(ex);
      const out = await ex.execute(PART[0], { requestId: 'r1' });
      expect(out.status).toBe('failed');
      expect(out.record.errorDetails.code).toBe('worker_crashed');
    } finally {
      if (saved === undefined) delete process.env.CAD_PYTHON; else process.env.CAD_PYTHON = saved;
    }
  });

  it('cancels an operation waiting for approval, with a record', async () => {
    const { ex } = await start([], 5000, undefined, () => new Promise(() => {}));
    const abort = new AbortController();
    setTimeout(() => abort.abort(), 100);
    const out = await ex.execute(MODIFY, { requestId: 'r1', signal: abort.signal });
    expect(out.status).toBe('cancelled');
    expect(out.record.errorDetails.code).toBe('cancelled');
  });

  it('fails verification and restores when a feature leaves no single valid solid', async () => {
    const { ex } = await start(KERNEL);
    expect((await ex.execute(EXTRUDE, { requestId: 'r1' })).status).toBe('succeeded');
    const rev = ex.store.document('doc-1')!.revision;
    expect((await ex.execute(op('s2', 'sketch_circle', { plane: 'top', center: { x: mm(200), y: mm(0) }, diameter: mm(10) }), { requestId: 'r1' })).status).toBe('succeeded');
    const two = await ex.execute(op('e2', 'extrude', { sketch: 's2', depth: mm(5) }), { requestId: 'r1' });
    expect(two.status).toBe('failed');
    expect(two.record.errorDetails.code).toBe('verification_failed');
    expect(two.record.validationResult.inspection.counts.solids).toBe(2);
    const hole = await ex.execute(op('h1', 'hole', { diameter: mm(6), positions: [{ x: mm(500), y: mm(500) }], through_all: true }), { requestId: 'r1' });
    expect(hole.record.errorDetails.code).toBe('verification_failed');
    expect(await features(ex)).toEqual(['p1', 's1', 'e1', 's2']);
    expect(ex.store.document('doc-1')!.revision).toBe(rev + 1);

    const bowtie = [[0, 0], [10, 10], [10, 0], [0, 10]].map(([x, y]) => ({ x: mm(x), y: mm(y) }));
    for (const o of [op('b1', 'new_part', { name: 'bow' }), op('b2', 'sketch_polyline', { plane: 'top', points: bowtie })]) {
      expect((await ex.execute(on('bow', o), { requestId: 'r1' })).status).toBe('succeeded');
    }
    const bow = await ex.execute(on('bow', op('b3', 'extrude', { sketch: 'b2', depth: mm(5) })), { requestId: 'r1' });
    expect(bow.status).toBe('failed');
    expect(bow.record.errorDetails.code).toBe('verification_failed');
    expect(bow.record.targetDocument.revisionAfter).toBe(bow.record.targetDocument.revisionBefore);
  });

  it('previews a kernel part as a GLB and refuses a document it does not hold', async () => {
    const { ex } = await start(KERNEL);
    expect((await ex.execute(EXTRUDE, { requestId: 'r1' })).status).toBe('succeeded');
    const out = await ex.preview('doc-1');
    expect(out.status).toBe('succeeded');
    expect(out.glb!.subarray(0, 4).toString('latin1')).toBe('glTF');
    expect(out.glb!.readUInt32LE(8)).toBe(out.glb!.length);
    const unknown = await ex.preview('nope');
    expect(unknown).toMatchObject({ status: 'failed', error: { code: 'precondition_failed' } });
  });

  it('views a document: features from the adapter inspect, volume and bounding box from the last record', async () => {
    const { ex } = await start(KERNEL);
    const done = await ex.execute(EXTRUDE, { requestId: 'r1' });
    const out = await ex.view('doc-1');
    expect(out.status).toBe('succeeded');
    expect(out.view!.features).toEqual([{ id: 'p1', type: 'new_part' }, { id: 's1', type: 'sketch_rectangle' }, { id: 'e1', type: 'extrude' }]);
    expect(out.view!.inspection).toEqual(done.record.validationResult.inspection);
    expect(out.view!.inspection!.volume_mm3).toBeCloseTo(40 * 20 * 10, 6);
    expect(out.view!.revision).toBe(3);
    expect(out.view!.recordOperation).toBe(done.operationId);
    expect(out.view!.tree).toBeNull(); // the kernel reads no native feature tree (L11 T7)
    expect(await ex.view('nope')).toMatchObject({ status: 'failed', error: { code: 'precondition_failed' } });
  });

  it('fails an export reported without a file, and keeps the measurement of a failed export', async () => {
    const { ex } = await start(KERNEL);
    expect((await ex.execute(EXTRUDE, { requestId: 'r1' })).status).toBe('succeeded');
    const worker = (ex as any).worker;
    const real = worker.request.bind(worker);
    let reply: any;
    worker.request = (msg: any, ...rest: any[]) => (msg.kind === 'op' && msg.operation.type === 'export' ? Promise.resolve(reply) : real(msg, ...rest));
    reply = { kind: 'result', call: 'export_document', status: 'succeeded', result: { artifact: 'x1' }, verification: null, error: null };
    const fileless = await ex.execute(op('x1', 'export', { format: 'step' }), { requestId: 'r1' });
    expect(fileless.status).toBe('failed');
    expect(fileless.record.errorDetails.code).toBe('verification_failed');
    expect(fileless.record.artifactReferences).toEqual([]);
    const measured = { valid: true, volume_mm3: 1, bbox_mm: { min: { x: 0, y: 0, z: 0 }, max: { x: 1, y: 1, z: 1 } }, counts: { solids: 1, faces: 6, edges: 12 } };
    reply = { kind: 'result', call: 'export_document', status: 'failed', result: null, verification: measured, error: { code: 'verification_failed', message: 'the re-imported step differs from the part' } };
    const failed = await ex.execute(op('x2', 'export', { format: 'step' }), { requestId: 'r1' });
    expect(failed.record.validationResult.export).toEqual(measured);
  });

  it('exports through the kernel with a hashed artifact and refuses a corrupted STEP with a record', async () => {
    const { ex, dir } = await start(['--adapter', 'kernel']);
    expect((await ex.execute(EXTRUDE, { requestId: 'r1' })).status).toBe('succeeded');
    const out = await ex.execute(op('x1', 'export', { format: 'step' }), { requestId: 'r1' });
    expect(out.status).toBe('succeeded');
    const [ref] = out.record.artifactReferences;
    const file = ex.store.artifact(ref.id)!;
    expect(createHash('sha256').update(readFileSync(file.path)).digest('hex')).toBe(ref.sha256);
    expect(out.record.validationResult.inspection.valid).toBe(true);

    const bad = join(dir, 'bad.step');
    writeFileSync(bad, 'ISO-10303-21;\nthis is not a step file\n');
    const data = readFileSync(bad);
    ex.store.addArtifact({ id: 'bad', kind: 'step', path: bad, sha256: createHash('sha256').update(data).digest('hex'), bytes: data.length });
    const copy = (artifact: string) => ({ ...op('i1', 'import', { artifact }), target: { document: 'doc-2' } });
    const refused = await ex.execute(copy('bad'), { requestId: 'r1' });
    expect(refused.status).toBe('failed');
    expect(refused.record.errorDetails.code).toBe('kernel_error');
    expect(ex.store.document('doc-2')).toBeUndefined();

    const before = (await ex.health()).ops;
    const unknown = await ex.execute(copy('nope'), { requestId: 'r1' });
    expect(unknown.record.errorDetails.code).toBe('precondition_failed');
    appendFileSync(file.path, '\n');
    const tampered = await ex.execute(copy(ref.id), { requestId: 'r1' });
    expect(tampered.record.errorDetails.code).toBe('precondition_failed');
    expect(tampered.record.errorDetails.message).toContain('changed');
    expect((await ex.health()).ops).toBe(before);
    expect(ex.store.document('doc-2')).toBeUndefined();

    // L10 T4: each record names the engine, and one roll-up per task holds the manifest list of the FreeCAD roadmap.
    expect(out.record.executionResult.engine).toEqual({ adapter: 'kernel', version: '1', cadVersion: expect.stringMatching(/^build123d \d/) });
    const m = ex.store.manifest('r1')!;
    expect(m.taskId).toBe('r1');
    expect(m.prompt).toBeNull();
    expect(m.operations.map((o: any) => [o.id, o.status])).toEqual([['p1', 'succeeded'], ['s1', 'succeeded'], ['e1', 'succeeded'],
      ['x1', 'succeeded'], ['i1', 'failed'], ['i1', 'failed'], ['i1', 'failed']]);
    expect(m.operations[3].type).toBe('export');
    expect(m.documents).toEqual(['doc-1', 'doc-2']);
    expect(m.engine).toEqual(out.record.executionResult.engine);
    expect(m.errors.map((e: any) => e.code)).toEqual(['kernel_error', 'precondition_failed', 'precondition_failed']);
    expect(m.verification).toEqual(out.record.validationResult.inspection);
    expect(m.exports).toEqual([{ path: file.path, sha256: ref.sha256 }]);
    expect(m.durationMs).toBeGreaterThanOrEqual(0);
    expect(m.recoveries).toBe(1); // the refused import reloaded doc-2's checkpoint; the two precondition refusals reached no adapter
    expect(m.outcome).toBe('not recorded'); // no route owned these operations, so nothing says whether the task finished (L10 T6 C1)
    expect(ex.store.manifest('nope')).toBeUndefined();
  });

  it('keeps every roadmap record field and sends the kernel millimetres', async () => {
    const { ex } = await start();
    const out = await ex.execute(op('s2', 'sketch_circle', { plane: 'top', diameter: { value: 1, unit: 'in' } }), { requestId: 'r1' });
    expect(out.status).toBe('succeeded');
    for (const field of ['requestedOperation', 'targetDocument', 'cadCommand', 'executionResult', 'validationResult', 'artifactReferences']) {
      expect(out.record[field], field).toBeTruthy();
    }
    expect(out.record.errorDetails).toBeNull();
    expect(Date.parse(out.record.executionResult.ended)).toBeGreaterThanOrEqual(Date.parse(out.record.executionResult.started));
    expect(out.record.cadCommand).toEqual({ call: 'create_sketch', params: { plane: 'top', diameter: { value: 25.4, unit: 'mm' } } });
    expect(out.record.targetDocument).toMatchObject({ id: 'doc-1', revisionBefore: 2, revisionAfter: 3 });
    expect(out.record.validationResult.inspection).not.toBeNull();
  });

  it('builds an assembly of placed copies on the kernel, records each step, and measures their interference in cm too (L15 T2)', async () => {
    const { ex } = await start(KERNEL);
    expect((await ex.execute(EXTRUDE, { requestId: 'r1' })).status).toBe('succeeded'); // doc-1: a 40 x 20 x 10 plate
    const at = (x: object) => ({ x, y: mm(0), z: mm(0) });
    const asm = (o: object) => on('asm-1', o);
    expect((await ex.execute(asm(op('a1', 'new_assembly', { name: 'pair' })), { requestId: 'r2' })).status).toBe('succeeded');
    expect((await ex.execute(asm(op('a2', 'add_component', { name: 'left', part: 'doc-1', position: at(mm(0)) })), { requestId: 'r2' })).status).toBe('succeeded');
    const second = await ex.execute(asm(op('a3', 'add_component', { name: 'right', part: 'doc-1', position: at({ value: 1, unit: 'cm' }) })), { requestId: 'r2' });
    expect(second.status).toBe('succeeded');
    expect(second.record.validationResult.inspection).toMatchObject({ valid: true, counts: { solids: 2 } });
    const got = await ex.execute(asm(op('a4', 'check_interference', {})), { requestId: 'r2' });
    expect(got.status).toBe('succeeded');
    expect(got.record.executionResult.result.volume_mm3).toBeCloseTo(30 * 20 * 10, 6); // the plate moved 10 mm along its 40 mm length
    expect((await ex.execute(asm(op('a5', 'add_component', { name: 'again', part: 'asm-1', position: at(mm(0)) })), { requestId: 'r2' })).status).toBe('failed');
    expect((await ex.execute(asm(op('a6', 'new_assembly', { name: 'twice' })), { requestId: 'r2' })).error?.message).toMatch(/already exists/);
  });

  it('counts an assembly\'s components from its own records, not from the adapter\'s reply (L15 T4 C10)', async () => {
    const { ex } = await start(KERNEL);
    expect((await ex.execute(EXTRUDE, { requestId: 'r1' })).status).toBe('succeeded');
    const at = { x: mm(0), y: mm(0), z: mm(0) };
    const asm = (o: object) => on('asm-1', o);
    expect((await ex.execute(asm(op('a1', 'new_assembly', { name: 'pair' })), { requestId: 'r2' })).status).toBe('succeeded');
    expect((await ex.execute(asm(op('a2', 'add_component', { name: 'left', part: 'doc-1', position: at })), { requestId: 'r2' })).status).toBe('succeeded');
    const worker = (ex as any).worker;
    const real = worker.request.bind(worker);
    // an adapter that reports the second component added while the assembly still holds one solid
    worker.request = (msg: any, ...rest: any[]) => (msg.kind === 'op' && msg.operation.type === 'add_component'
      ? Promise.resolve({ kind: 'result', call: 'create_assembly', status: 'succeeded', result: { id: 'a3', components: 1 }, verification: null, error: null }) : real(msg, ...rest));
    const lied = await ex.execute(asm(op('a3', 'add_component', { name: 'right', part: 'doc-1', position: at })), { requestId: 'r2' });
    expect(lied.status).toBe('failed');
    expect(lied.record.errorDetails.message).toMatch(/is not 2 valid solids/);
  });
});
