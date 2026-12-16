import { DatabaseSync } from 'node:sqlite';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS documents (
  id TEXT PRIMARY KEY, kind TEXT NOT NULL, adapter TEXT NOT NULL, revision INTEGER NOT NULL,
  checkpoint TEXT, state TEXT NOT NULL DEFAULT 'ok', created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS operations (
  row_id TEXT PRIMARY KEY, op_id TEXT NOT NULL, request_id TEXT NOT NULL, document_id TEXT NOT NULL,
  seq INTEGER NOT NULL, envelope_json TEXT NOT NULL, status TEXT NOT NULL, command_json TEXT);
CREATE TABLE IF NOT EXISTS records (
  id INTEGER PRIMARY KEY AUTOINCREMENT, operation_row_id TEXT NOT NULL REFERENCES operations(row_id),
  document_id TEXT NOT NULL, revision_before INTEGER NOT NULL, revision_after INTEGER NOT NULL,
  command_json TEXT NOT NULL, result_json TEXT NOT NULL, validation_json TEXT NOT NULL, approval_json TEXT NOT NULL,
  error_json TEXT NOT NULL, artifacts_json TEXT NOT NULL, started_at TEXT NOT NULL, ended_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS artifacts (
  id TEXT PRIMARY KEY, kind TEXT NOT NULL, path TEXT NOT NULL, sha256 TEXT NOT NULL, bytes INTEGER NOT NULL, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS tasks (request_id TEXT PRIMARY KEY, prompt TEXT, outcome TEXT, error TEXT);
`;

// A process killed with a store open can leave its -shm mapped for a few seconds, and the next first open then fails with an
// I/O error (SQLITE_IOERR_TRUNCATE, 1546). Such an open is retried for up to 5 s (L6 council D3).
export function openSqlite(path: string, init: string) {
  for (const end = Date.now() + 5_000; ;) {
    const db = new DatabaseSync(path);
    try {
      db.exec(init);
      return db;
    } catch (e) {
      db.close();
      if (((e as { errcode?: number }).errcode! & 0xff) !== 10 || Date.now() > end) throw e;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100);
    }
  }
}

export interface Artifact { id: string; kind: string; path: string; sha256: string; bytes: number }

export interface OpRow { rowId: string; opId: string; docId: string }
export interface Doc { id: string; kind: string; adapter: string; revision: number; checkpoint: string | null; state: string }
export interface RecordInput {
  revisionBefore: number; revisionAfter: number; command: unknown; result: unknown; validation: unknown;
  approval: unknown; error: unknown; artifacts: unknown[]; started: string; ended: string;
}

export class CadStore {
  private db: DatabaseSync;

  constructor(path: string) {
    this.db = openSqlite(path, 'PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;' + SCHEMA); // a write waits out another writer (L6 council R2)
    if (!this.db.prepare("SELECT 1 FROM pragma_table_info('operations') WHERE name = 'command_json'").get())
      this.db.exec('ALTER TABLE operations ADD COLUMN command_json TEXT');
    if (!this.db.prepare("SELECT 1 FROM pragma_table_info('tasks') WHERE name = 'error'").get())
      this.db.exec('ALTER TABLE tasks ADD COLUMN error TEXT');
    // One server owns this store, so a task still running when it opens was stopped with the server (L10 T6 C1).
    this.db.exec("UPDATE tasks SET outcome = 'interrupted' WHERE outcome = 'running'");
  }

  document(id: string): Doc | undefined {
    return this.db.prepare('SELECT * FROM documents WHERE id = ?').get(id) as unknown as Doc | undefined;
  }

  documents(): Doc[] {
    return this.db.prepare('SELECT * FROM documents').all() as unknown as Doc[];
  }

  setDocState(id: string, state: string) {
    this.db.prepare('UPDATE documents SET state = ? WHERE id = ?').run(state, id);
  }

  insertOperation(r: OpRow, requestId: string, envelope: unknown) {
    const { n } = this.db.prepare('SELECT COUNT(*) AS n FROM operations WHERE document_id = ?').get(r.docId) as { n: number };
    this.db.prepare('INSERT INTO operations (row_id, op_id, request_id, document_id, seq, envelope_json, status) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(r.rowId, r.opId, requestId, r.docId, n, JSON.stringify(envelope ?? null), 'pending');
  }

  // The CAD command is kept from the moment it is sent, so an operation closed after its worker stopped still records it (L6 council D17).
  setStatus(rowId: string, status: string, command?: object) {
    if (command) this.db.prepare('UPDATE operations SET status = ?, command_json = ? WHERE row_id = ?').run(status, JSON.stringify(command), rowId);
    else this.db.prepare('UPDATE operations SET status = ? WHERE row_id = ?').run(status, rowId);
  }

  addArtifact(a: Artifact) {
    this.db.prepare('INSERT INTO artifacts (id, kind, path, sha256, bytes, created_at) VALUES (?, ?, ?, ?, ?, ?)')
      .run(a.id, a.kind, a.path, a.sha256, a.bytes, new Date().toISOString());
  }

  artifact(id: string): Artifact | undefined {
    return this.db.prepare('SELECT id, kind, path, sha256, bytes FROM artifacts WHERE id = ?').get(id) as unknown as Artifact | undefined;
  }

  hasSucceeded(docId: string, opId: string): boolean {
    return !!this.db.prepare("SELECT 1 FROM operations WHERE document_id = ? AND op_id = ? AND status = 'succeeded'").get(docId, opId);
  }

  lastInspection(docId: string): { rowId: string; inspection: any } | undefined {
    const r = this.db.prepare(`SELECT r.operation_row_id AS rowId, r.validation_json AS v FROM records r JOIN operations o ON o.row_id = r.operation_row_id
      WHERE r.document_id = ? AND o.status = 'succeeded' ORDER BY r.id DESC LIMIT 1`).get(docId) as { rowId: string; v: string } | undefined;
    return r && { rowId: r.rowId, inspection: JSON.parse(r.v).inspection ?? null };
  }

  // Each operation that succeeded, less a feature a later delete_feature removed (L13 T5 C3).
  succeededTypes(docId: string): Map<string, string> {
    const rows = this.db.prepare(`SELECT op_id AS id, json_extract(envelope_json, '$.type') AS type FROM operations
      WHERE document_id = ? AND status = 'succeeded' AND op_id NOT IN (SELECT json_extract(envelope_json, '$.params.feature') FROM operations
        WHERE document_id = ? AND status = 'succeeded' AND json_extract(envelope_json, '$.type') = 'delete_feature')`).all(docId, docId) as Array<{ id: string; type: string }>;
    return new Map(rows.map((r) => [r.id, r.type]));
  }

  countSucceededType(docId: string, type: string): number {
    return (this.db.prepare(`SELECT COUNT(*) AS n FROM operations WHERE document_id = ? AND status = 'succeeded'
      AND json_extract(envelope_json, '$.type') = ?`).get(docId, type) as { n: number }).n;
  }

  hasSucceededType(docId: string, types: string[]): boolean {
    return !!this.db.prepare(`SELECT 1 FROM operations WHERE document_id = ? AND status = 'succeeded'
      AND json_extract(envelope_json, '$.type') IN (${types.map(() => '?').join(', ')})`).get(docId, ...types);
  }

  unfinished(): Array<OpRow & { status: string; command: object | null }> {
    return (this.db.prepare(`SELECT row_id AS rowId, op_id AS opId, document_id AS docId, status, command_json FROM operations
      WHERE status IN ('pending', 'validated', 'awaiting_approval', 'running', 'inspecting')`).all() as any[])
      .map(({ command_json, ...r }) => ({ ...r, command: command_json ? JSON.parse(command_json) : null }));
  }

  // The operations one request ran, in order, so a request that stops partway can still report what it recorded.
  operationsFor(requestId: string): Array<{ rowId: string; type: string; status: string }> {
    return (this.db.prepare('SELECT row_id AS rowId, envelope_json, status FROM operations WHERE request_id = ? ORDER BY document_id, seq').all(requestId) as any[])
      .map((r) => ({ rowId: r.rowId, type: String(JSON.parse(r.envelope_json)?.type ?? ''), status: r.status }));
  }

  // The document change, the record and the status land together or not at all.
  commit(row: OpRow, status: string, rec: RecordInput, doc?: Doc, files: Artifact[] = []) {
    this.db.exec('BEGIN');
    try {
      files.forEach((a) => this.addArtifact(a));
      if (doc) {
        this.db.prepare(`INSERT INTO documents (id, kind, adapter, revision, checkpoint, state, created_at) VALUES (?, ?, ?, ?, ?, 'ok', ?)
          ON CONFLICT(id) DO UPDATE SET revision = excluded.revision, checkpoint = excluded.checkpoint, state = 'ok'`)
          .run(doc.id, doc.kind, doc.adapter, doc.revision, doc.checkpoint, rec.ended);
      }
      this.db.prepare(`INSERT INTO records (operation_row_id, document_id, revision_before, revision_after, command_json, result_json,
          validation_json, approval_json, error_json, artifacts_json, started_at, ended_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(row.rowId, row.docId, rec.revisionBefore, rec.revisionAfter, JSON.stringify(rec.command ?? null), JSON.stringify(rec.result ?? null),
          JSON.stringify(rec.validation), JSON.stringify(rec.approval), JSON.stringify(rec.error ?? null), JSON.stringify(rec.artifacts), rec.started, rec.ended);
      this.setStatus(row.rowId, status);
      this.db.exec('COMMIT');
    } catch (e) {
      this.db.exec('ROLLBACK');
      throw e;
    }
  }

  record(rowId: string): any {
    const r = this.db.prepare(`SELECT o.envelope_json, o.status, r.* FROM records r JOIN operations o ON o.row_id = r.operation_row_id
      WHERE r.operation_row_id = ? ORDER BY r.id DESC LIMIT 1`).get(rowId) as any;
    if (!r) return undefined;
    return {
      status: r.status,
      requestedOperation: JSON.parse(r.envelope_json),
      targetDocument: { id: r.document_id, revisionBefore: r.revision_before, revisionAfter: r.revision_after },
      cadCommand: JSON.parse(r.command_json),
      executionResult: JSON.parse(r.result_json),
      validationResult: JSON.parse(r.validation_json),
      errorDetails: JSON.parse(r.error_json),
      artifactReferences: JSON.parse(r.artifacts_json),
      approval: JSON.parse(r.approval_json),
    };
  }

  // A new outcome replaces the last one and its error, so a task started again is not left with its old failure.
  task(requestId: string, t: { prompt?: string; outcome?: string; error?: string }) {
    this.db.prepare(`INSERT INTO tasks (request_id, prompt, outcome, error) VALUES (?, ?, ?, ?)
      ON CONFLICT(request_id) DO UPDATE SET prompt = coalesce(excluded.prompt, prompt), outcome = coalesce(excluded.outcome, outcome),
        error = CASE WHEN excluded.outcome IS NULL THEN error ELSE excluded.error END`)
      .run(requestId, t.prompt ?? null, t.outcome ?? null, t.error ?? null);
  }

  // One roll-up per task (request), from its records: the manifest list of docs/roadmap/FREECAD_ROADMAP.md (L10 T4).
  manifest(requestId: string) {
    const task = this.db.prepare('SELECT prompt, outcome, error FROM tasks WHERE request_id = ?').get(requestId) as
      { prompt: string | null; outcome: string | null; error: string | null } | undefined;
    const rows = (this.db.prepare(`SELECT o.row_id, o.op_id, o.document_id, o.envelope_json, o.status, r.result_json, r.validation_json, r.error_json,
        r.artifacts_json, r.started_at, r.ended_at FROM operations o LEFT JOIN records r ON r.id = (SELECT max(id) FROM records WHERE operation_row_id = o.row_id)
      WHERE o.request_id = ? ORDER BY o.rowid`).all(requestId) as any[]).map((r) => ({ ...r, result: JSON.parse(r.result_json ?? 'null'),
      validation: JSON.parse(r.validation_json ?? '{}'), error: JSON.parse(r.error_json ?? 'null'), artifacts: JSON.parse(r.artifacts_json ?? '[]') }));
    if (!task && !rows.length) return undefined;
    const starts: string[] = rows.map((r) => r.started_at).filter(Boolean).sort();
    const ends: string[] = rows.map((r) => r.ended_at).filter(Boolean).sort();
    return {
      taskId: requestId,
      prompt: task?.prompt ?? null,
      operations: rows.map((r) => ({ operation: r.row_id, id: r.op_id, type: JSON.parse(r.envelope_json)?.type ?? null, document: r.document_id,
        status: r.status, plan: JSON.parse(r.envelope_json), started: r.started_at, ended: r.ended_at })),
      documents: [...new Set(rows.map((r) => r.document_id))],
      engine: rows.map((r) => r.result?.engine).filter(Boolean).at(-1) ?? null,
      errors: [...rows.filter((r) => r.error).map((r) => ({ operation: r.row_id, code: r.error.code, message: r.error.message })),
        ...(task?.error ? [{ operation: null, code: 'task_failed', message: task.error }] : [])],
      verification: rows.filter((r) => r.status === 'succeeded' && r.validation.inspection).at(-1)?.validation.inspection ?? null,
      exports: rows.flatMap((r) => r.artifacts).map((a: any) => ({ path: this.artifact(a.id)?.path ?? null, sha256: a.sha256 })),
      started: starts[0] ?? null,
      ended: ends.at(-1) ?? null,
      durationMs: starts.length && ends.length ? Date.parse(ends.at(-1)!) - Date.parse(starts[0]) : null,
      // A recovery is a document reloaded from its checkpoint after a failed operation or a worker that stopped.
      recoveries: rows.filter((r) => r.validation.restore && !r.validation.restore.error).length,
      // Only the task's owner knows whether it finished: records that all succeeded can still be a part left unfinished (L10 T6 C1, C2).
      outcome: task?.outcome ?? 'not recorded',
    };
  }

  close() {
    this.db.close();
  }
}
