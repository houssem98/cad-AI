import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CadStore, type Artifact, type Doc, type OpRow } from './cadStore';
import { CadWorker, WorkerError } from './cadWorker';
import { validateParameter, validateProposal } from './operationSchema';
import { log } from '../log';
import type { DocumentView } from '../../types/cad';

// docs/cad-agent/architecture/EXECUTION_AND_VERIFICATION.md is the lifecycle this file implements.
const MM: Record<string, number> = { mm: 1, cm: 10, m: 1000, in: 25.4 };
const CONSEQUENTIAL = new Set(['modify_dimension', 'delete_feature']);
const CREATES = new Set(['new_part', 'import', 'new_assembly']);
// Once a document holds a solid, every operation must leave it exactly one valid solid (I3).
const SOLID = ['extrude', 'cut', 'hole', 'fillet', 'chamfer', 'import'];
const defaultDeadline = (type: string) => (type === 'import' || type === 'export' ? 120_000 : 30_000);
const sha256 = (data: Buffer) => createHash('sha256').update(data).digest('hex');

export type Decision = 'approved' | 'denied' | 'auto';
// Permission level per tool (operation type), L8 T3: allow runs it, approve asks the user first, deny refuses it.
export type Permission = 'allow' | 'approve' | 'deny';
export interface ExecutorOptions {
  dbPath: string;
  dataDir: string;
  workerArgs?: string[];
  python?: string; // the worker's interpreter; CAD_PYTHON, then python, when unset
  deadlineMs?: (type: string) => number;
  approve?: (op: any) => Promise<Decision>;
  permissions?: Record<string, Permission>;
}
interface TypedError { code: string; message: string; details?: object }
export interface Outcome { operationId: string; status: string; record: any; error?: TypedError }

// The adapter the server runs and its interpreter (L12 T1): the kernel by default, or FreeCAD on FreeCAD's own Python.
export function engineConfig(env: Record<string, string | undefined>): Pick<ExecutorOptions, 'workerArgs' | 'python'> {
  const adapter = env.CAD_ADAPTER || 'kernel';
  if (adapter === 'kernel') return { workerArgs: ['--adapter', 'kernel'], python: env.CAD_PYTHON };
  if (adapter !== 'freecad') throw new Error(`CAD_ADAPTER is ${adapter}; it must be kernel or freecad`);
  if (!env.FREECAD_PYTHON) throw new Error("CAD_ADAPTER is freecad, so FREECAD_PYTHON must name FreeCAD's bundled python.exe");
  return { workerArgs: ['--adapter', 'freecad'], python: env.FREECAD_PYTHON };
}

function toMm(v: any): any {
  if (Array.isArray(v)) return v.map(toMm);
  if (v && typeof v === 'object') {
    if (typeof v.value === 'number' && Object.hasOwn(MM, v.unit)) return { value: v.value * MM[v.unit], unit: 'mm' };
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, toMm(x)]));
  }
  return v;
}

export class Executor {
  private halted: TypedError | null = null;
  private closed = false;
  private caps: any;
  private tail: Promise<unknown> = Promise.resolve();

  private constructor(readonly store: CadStore, private worker: CadWorker, private opts: ExecutorOptions) {}

  static async open(opts: ExecutorOptions): Promise<Executor> {
    mkdirSync(join(opts.dataDir, 'checkpoints'), { recursive: true });
    mkdirSync(join(opts.dataDir, 'artifacts'), { recursive: true });
    const worker = new CadWorker([...(opts.workerArgs ?? []), '--artifacts', join(opts.dataDir, 'artifacts')], opts.python);
    const ex = new Executor(new CadStore(opts.dbPath), worker, opts);
    await ex.reloadAll();
    // Named before any record is written, so a refusal or a crash found at restart names its adapter too (L12 T6 C5); a worker
    // that cannot start leaves it unnamed, and the first operation's record says why.
    await ex.capabilities().catch(() => undefined);
    for (const row of ex.store.unfinished()) {
      const rev = ex.store.document(row.docId)?.revision ?? 0;
      const base = { started: new Date().toISOString(), rev, revAfter: rev };
      if (row.status === 'running' || row.status === 'inspecting') {
        const restore = await ex.look(row.docId).catch(() => null);
        ex.finish(row, 'failed', { ...base, command: row.command, validation: { restore },
          error: { code: 'worker_crashed', message: 'the server stopped while this operation ran; the document was restored from its checkpoint' } });
      } else {
        ex.finish(row, 'cancelled', { ...base, validation: {}, error: { code: 'cancelled', message: 'the server stopped before this operation ran' } });
      }
    }
    return ex;
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    this.worker.close();
    this.store.close();
  }

  health() {
    return this.serial(() => this.worker.request({ kind: 'health' }));
  }

  inspect(docId: string) {
    return this.serial(() => this.look(docId));
  }

  execute(proposal: any, ctx: { requestId: string; signal?: AbortSignal; agent?: boolean | 'assembly' }): Promise<Outcome> {
    return this.serial(() => this.run(proposal, ctx));
  }

  // The feature tree from the adapter's inspect, and volume and bounding box from the last succeeded record.
  view(docId: string): Promise<{ status: string; view?: DocumentView; error?: TypedError }> {
    return this.serial(async () => {
      const doc = this.store.document(docId);
      if (!doc) return { status: 'failed', error: { code: 'precondition_failed', message: `document ${docId} does not exist` } };
      try {
        const { result } = await this.look(docId);
        const tree = await this.worker.request({ kind: 'tree', document: docId }); // the CAD application's own tree, or unsupported
        const types = this.store.succeededTypes(docId);
        const last = this.store.lastInspection(docId);
        return { status: 'succeeded', view: { id: docId, revision: doc.revision, material: result.material ?? null,
          features: result.features.map((id: string) => ({ id, type: types.get(id) ?? 'unknown' })),
          tree: tree.status === 'succeeded' ? tree.tree : null,
          inspection: last?.inspection ?? null, recordOperation: last?.rowId ?? null } };
      } catch (e) {
        if (!(e instanceof WorkerError)) throw e;
        await this.reloadAll();
        return { status: 'failed', error: { code: e.code, message: e.message } };
      }
    });
  }

  // The kernel's tessellation of a document as a GLB, for the viewport. A preview, never evidence (I3).
  preview(docId: string): Promise<{ status: string; glb?: Buffer; error?: TypedError }> {
    return this.serial(async () => {
      if (!this.store.document(docId)) return { status: 'failed', error: { code: 'precondition_failed', message: `document ${docId} does not exist` } };
      try {
        const r = await this.worker.request({ kind: 'tessellate', document: docId });
        return r.status === 'succeeded' ? { status: 'succeeded', glb: Buffer.from(r.glb, 'base64') } : { status: r.status, error: r.error };
      } catch (e) {
        if (!(e instanceof WorkerError)) throw e;
        await this.reloadAll();
        return { status: 'failed', error: { code: e.code, message: e.message } };
      }
    });
  }

  // The operations that rebuild a document's solid as editable features (STEP-to-CAD), or why the kernel cannot.
  plan(docId: string): Promise<{ status: string; operations?: any[]; error?: TypedError }> {
    return this.serial(async () => {
      try {
        const r = await this.worker.request({ kind: 'plan', document: docId });
        return r.status === 'succeeded' ? { status: 'succeeded', operations: r.operations } : { status: r.status, error: r.error };
      } catch (e) {
        if (!(e instanceof WorkerError)) throw e;
        await this.reloadAll();
        return { status: 'failed', error: { code: e.code, message: e.message } };
      }
    });
  }

  // The volume of the symmetric difference of two documents' solids, measured by the kernel.
  compare(docId: string, other: string): Promise<{ status: string; difference_mm3?: number; error?: TypedError }> {
    return this.serial(async () => {
      try {
        const r = await this.worker.request({ kind: 'compare', document: docId, other });
        return r.status === 'succeeded' ? { status: 'succeeded', difference_mm3: r.difference_mm3 } : { status: r.status, error: r.error };
      } catch (e) {
        if (!(e instanceof WorkerError)) throw e;
        await this.reloadAll();
        return { status: 'failed', error: { code: e.code, message: e.message } };
      }
    });
  }

  // Drawings of a document's solid (L7 T1) in a new folder of the data directory: SVG, DXF and PDF, dimensioned from the kernel.
  drawing(docId: string): Promise<{ status: string; files?: Record<string, string>; dimensions?: any[]; error?: TypedError }> {
    return this.serial(async () => {
      try {
        const r = await this.worker.request({ kind: 'draw', document: docId, folder: join(this.opts.dataDir, 'drawings', randomUUID()) });
        return r.status === 'succeeded' ? { status: 'succeeded', files: r.files, dimensions: r.dimensions } : { status: r.status, error: r.error };
      } catch (e) {
        if (!(e instanceof WorkerError)) throw e;
        await this.reloadAll();
        return { status: 'failed', error: { code: e.code, message: e.message } };
      }
    });
  }

  // A vector drawing read back into a spec and a request for the agent, or a question (L7 T2); a raster image is unsupported.
  // A drawing is a file, not a CAD document, so the kernel's Python reads it whichever adapter builds the part: FreeCAD's own
  // Python has no ezdxf (L12 T2). The reader needs no adapter, so it runs on the test double, and only for this one request.
  async readDrawing(path: string): Promise<{ status: string; drawing?: any; error?: TypedError }> {
    const reader = new CadWorker(['--adapter', 'double']); // CAD_PYTHON, the kernel's, or python
    try {
      const r = await reader.request({ kind: 'read_drawing', path });
      return r.status === 'succeeded' ? { status: 'succeeded', drawing: r.drawing } : { status: r.status, error: r.error };
    } catch (e) {
      if (!(e instanceof WorkerError)) throw e;
      return { status: 'failed', error: { code: e.code, message: e.message } };
    } finally {
      reader.close();
    }
  }

  // The worker answers one request at a time, so every public call waits for the one before it.
  private serial<T>(f: () => Promise<T>): Promise<T> {
    const next = this.tail.then(f);
    this.tail = next.catch(() => undefined);
    return next;
  }

  private look(docId: string) {
    return this.worker.request({ kind: 'inspect', document: docId });
  }

  private async run(proposal: any, ctx: { requestId: string; signal?: AbortSignal; agent?: boolean | 'assembly' }): Promise<Outcome> {
    const started = new Date().toISOString();
    const row: OpRow = { rowId: randomUUID(), opId: String(proposal?.id ?? ''), docId: String(proposal?.target?.document ?? '') };
    if (this.halted) return { operationId: row.rowId, status: 'failed', record: null, error: this.halted };
    const rev = this.store.document(row.docId)?.revision ?? 0;
    const base = { started, rev, revAfter: rev };
    const type = String(proposal?.type);
    const permits = this.opts.permissions ?? {};
    // A level can deny a consequential type but never waive its approval (council X10, the human's decision).
    const set = Object.hasOwn(permits, type) ? permits[type] : 'allow';
    const level = set === 'deny' ? 'deny' : CONSEQUENTIAL.has(type) ? 'approve' : set;
    const approval = { required: level === 'approve', decision: null as Decision | null };
    let command: object | null = null;
    let schema: object[] = [];
    try {
      this.store.insertOperation(row, ctx.requestId, proposal);
      schema = validateProposal(proposal, ctx.agent);
      if (!schema.length && type === 'modify_dimension') {
        const [feature, ...name] = String(proposal.params.parameter).split('.');
        const target = this.store.succeededTypes(row.docId).get(feature);
        if (target) schema = validateParameter(target, name.join('.'), proposal.params.value);
      }
      if (schema.length) return this.finish(row, 'failed', { ...base, validation: { schema }, error: { code: 'validation_failed', message: 'refused by the operation schema', details: { errors: schema } } });
      if (level === 'deny') return this.finish(row, 'failed', { ...base, validation: { schema }, error: { code: 'permission_denied', message: `${type} is not permitted` } });
      const pre = this.preconditions(proposal, row, rev);
      if (pre) return this.finish(row, 'failed', { ...base, validation: { schema, preconditions: pre }, error: { code: 'precondition_failed', message: pre } });
      this.store.setStatus(row.rowId, 'validated');
      // An adapter imports a file path; the model names an artifact id, and only ids this store issued, unchanged since, resolve.
      let params = toMm(proposal.params);
      if (proposal.type === 'import') {
        const id = proposal.params.artifact;
        const source = this.store.artifact(String(id));
        const problem = !source ? `artifact ${id} does not exist`
          : !existsSync(source.path) || sha256(readFileSync(source.path)) !== source.sha256 ? `artifact ${id} changed since it was stored` : null;
        if (problem) return this.finish(row, 'failed', { ...base, validation: { schema, preconditions: problem }, error: { code: 'precondition_failed', message: problem } });
        params = { ...params, artifact: source!.path };
      }
      const { manifest, calls } = await this.capabilities();
      const lacks = manifest.operations[proposal.type] !== 'supported' || (proposal.type === 'export' && !manifest.exports.includes(proposal.params.format));
      if (lacks) return this.finish(row, 'unsupported', { ...base, validation: { schema }, error: { code: 'unsupported', message: `${proposal.type} is not supported by the ${manifest.adapter} adapter` } });

      if (approval.required) {
        this.store.setStatus(row.rowId, 'awaiting_approval');
        const answer = await this.decide(proposal, ctx.signal);
        if (answer === 'cancelled') return this.finish(row, 'cancelled', { ...base, approval, validation: { schema }, error: { code: 'cancelled', message: 'cancelled by the user while waiting for approval' } });
        approval.decision = answer;
        if (answer === 'denied') return this.finish(row, 'cancelled', { ...base, approval, validation: { schema }, error: { code: 'approval_denied', message: 'the user did not approve this operation' } });
        const again = this.preconditions(proposal, row, rev);
        if (again) return this.finish(row, 'failed', { ...base, approval, validation: { schema, preconditions: again }, error: { code: 'precondition_failed', message: again } });
      }

      const op = { ...proposal, params, status: 'running' };
      const deadline = Date.now() + (this.opts.deadlineMs ?? defaultDeadline)(proposal.type);
      command = { call: calls[proposal.type], params: op.params };
      this.store.setStatus(row.rowId, 'running', command);
      const res = await this.worker.request({ kind: 'op', operation: op }, deadline - Date.now(), ctx.signal);
      if (res.result?.native) command = { ...command, native: res.result.native }; // what the CAD application holds (council C3)
      if (res.status !== 'succeeded') {
        const restore = await this.restore(row.docId);
        return this.finish(row, res.status, { ...base, approval, command, result: res.result, validation: { schema, restore, export: res.verification ?? null }, error: res.error });
      }
      this.store.setStatus(row.rowId, 'inspecting');
      const inspection = await this.worker.request({ kind: 'inspect', document: row.docId }, deadline - Date.now(), ctx.signal);
      const unverified = this.unverified(proposal, row.docId, inspection.verification, res);
      if (unverified) {
        const restore = await this.restore(row.docId);
        return this.finish(row, 'failed', { ...base, approval, command, result: res.result,
          validation: { schema, preconditions: 'passed', inspection: inspection.verification, export: res.verification ?? null, restore }, error: { code: 'verification_failed', message: unverified } });
      }
      const checkpoint = join(this.opts.dataDir, 'checkpoints', `${row.rowId}.ckpt`);
      await this.worker.request({ kind: 'save', document: row.docId, path: checkpoint }, deadline - Date.now(), ctx.signal);
      const prev = this.store.document(row.docId);
      const doc: Doc = { id: row.docId, kind: prev?.kind ?? (proposal.type === 'new_assembly' ? 'assembly' : 'part'), adapter: manifest.adapter, revision: rev + 1, checkpoint, state: 'ok' };
      const files: Artifact[] = [];
      if (proposal.type === 'export') {
        const data = readFileSync(res.result.path); // the record's hash is the executor's own, not the worker's claim
        files.push({ id: randomUUID(), kind: String(res.result.format), path: String(res.result.path), sha256: sha256(data), bytes: data.length });
      }
      const artifacts = files.map((a) => ({ id: a.id, sha256: a.sha256 }));
      return this.finish(row, 'succeeded', { ...base, revAfter: rev + 1, approval, command, result: res.result, validation: { schema, preconditions: 'passed', inspection: inspection.verification, export: res.verification ?? null }, artifacts }, doc, files);
    } catch (e) {
      if (e instanceof WorkerError) {
        await this.reloadAll();
        const restore = await this.look(row.docId).catch(() => null);
        const status = e.code === 'cancelled' ? 'cancelled' : 'failed';
        return this.finish(row, status, { ...base, approval, command, validation: { schema, restore }, error: { code: e.code, message: e.message } });
      }
      const restore = await this.restore(row.docId);
      return this.finish(row, 'failed', { ...base, approval, command, validation: { schema, restore }, error: { code: 'storage_error', message: String(e) } });
    }
  }

  private unverified(p: any, docId: string, v: any, res: any): string | null {
    if (p.type === 'export' && !(res.result?.path && existsSync(res.result.path) && res.verification)) return 'the adapter reported an export with no file or no re-import measurement';
    // An assembly holds one valid solid per component, each a placed copy of a part (L15 T2), counted from its own records, not
    // from the adapter's reply (L15 T4 C10).
    if (p.type === 'add_component') {
      const n = this.store.countSucceededType(docId, 'add_component') + 1;
      return v?.valid && v.counts?.solids === n && res.result?.components === n ? null : `after add_component ${p.id} the assembly is not ${n} valid solids`;
    }
    if (!SOLID.includes(p.type) && !this.store.hasSucceededType(docId, SOLID)) return null;
    if (!v?.valid) return `after ${p.type} ${p.id} the part is not a valid solid`;
    if (v.counts?.solids !== 1) return `after ${p.type} ${p.id} the part has ${v.counts?.solids} solids, not 1`;
    return null;
  }

  // Only an explicit approved or auto runs the operation; any other answer, or a failed approval request, is a denial.
  private decide(proposal: any, signal?: AbortSignal): Promise<Decision | 'cancelled'> {
    const approve = this.opts.approve;
    if (!approve) return Promise.resolve('denied');
    return new Promise((resolve) => {
      if (signal?.aborted) return resolve('cancelled');
      const onAbort = () => resolve('cancelled');
      signal?.addEventListener('abort', onAbort, { once: true });
      Promise.resolve().then(() => approve(proposal))
        .then((d): Decision => (d === 'approved' || d === 'auto' ? d : 'denied'), (): Decision => 'denied')
        .then((d) => { signal?.removeEventListener('abort', onAbort); resolve(d); });
    });
  }

  private preconditions(p: any, row: OpRow, rev: number): string | null {
    const doc = this.store.document(row.docId);
    if (doc?.state === 'unknown') return 'the document state is unknown; reopen it';
    const creates = CREATES.has(p.type);
    if (creates ? doc : !doc) return creates ? 'the document already exists' : 'the document does not exist';
    if ((doc?.revision ?? 0) !== rev) return 'the document changed since validation';
    if (this.store.hasSucceeded(row.docId, row.opId)) return `operation id ${row.opId} is already used in this document`;
    for (const c of p.preconditions) {
      if (c.kind === 'document_kind' && doc?.kind !== c.value) return `the document is not a ${c.value}`;
      if (c.kind === 'document_revision' && rev !== c.value) return `the document is at revision ${rev}, not ${c.value}`;
      if (c.kind === 'feature_exists' && !this.store.succeededTypes(row.docId).has(String(c.value))) return `feature ${c.value} does not exist`;
    }
    return null;
  }

  // The adapter and CAD application versions, once the worker has named them (L10 T4); an operation refused before then has none.
  private engine() {
    const m = this.caps?.manifest;
    return m ? { adapter: m.adapter, version: m.version, cadVersion: m.cad_version } : null;
  }

  private async capabilities(): Promise<{ manifest: any; calls: Record<string, string> }> {
    this.caps ??= await this.worker.request({ kind: 'capabilities' });
    return this.caps;
  }

  // After a worker restart every document is gone from its memory, so all of them come back from their checkpoints.
  private async reloadAll() {
    for (const d of this.store.documents()) {
      // a document that loads is known again, however an earlier load ended (L13 T5)
      try { await this.load(d.id, d.checkpoint); this.store.setDocState(d.id, 'ok'); } catch { this.store.setDocState(d.id, 'unknown'); }
    }
  }

  // A checkpoint the worker cannot open fails its load and leaves the worker running (council C4).
  private async load(docId: string, path: string | null) {
    const r = await this.worker.request({ kind: 'load', document: docId, path });
    if (r.status === 'failed') throw new Error(`the checkpoint of ${docId} did not load: ${r.error?.message}`);
  }

  private async restore(docId: string) {
    try {
      await this.load(docId, this.store.document(docId)?.checkpoint ?? null);
      return await this.look(docId);
    } catch (e) {
      this.store.setDocState(docId, 'unknown');
      return { error: String(e) };
    }
  }

  private finish(row: OpRow, status: string, f: { started: string; rev: number; revAfter: number; validation: object; approval?: object; command?: object | null; result?: unknown; error?: TypedError | null; artifacts?: object[] }, doc?: Doc, files: Artifact[] = []): Outcome {
    const ended = new Date().toISOString();
    try {
      this.store.commit(row, status, {
        revisionBefore: f.rev, revisionAfter: f.revAfter, command: f.command ?? null, result: { status, result: f.result ?? null, started: f.started, ended, engine: this.engine() },
        validation: f.validation, approval: f.approval ?? { required: false, decision: null }, error: f.error ?? null,
        artifacts: f.artifacts ?? [], started: f.started, ended,
      }, doc, files);
    } catch (e) {
      this.halted = { code: 'storage_error', message: String(e) }; // no further operation runs until the server restarts with working storage
      console.error('storage_error', e);
      return { operationId: row.rowId, status: 'failed', record: null, error: this.halted };
    }
    // The record is committed, so the outcome reports it; an audit line that cannot be written halts the executor (council X6).
    try {
      log(join(this.opts.dataDir, 'operations.log'), 'operation', { operation: row.rowId, op: row.opId, document: row.docId, status, error: f.error?.code ?? null });
    } catch (e) {
      this.halted = { code: 'storage_error', message: `the operation log could not be written: ${e}` };
      console.error('storage_error', e);
    }
    return { operationId: row.rowId, status, record: this.store.record(row.rowId), ...(f.error ? { error: f.error } : {}) };
  }
}
