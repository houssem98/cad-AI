import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { CadStore } from './cadStore';

const dbPath = () => join(mkdtempSync(join(tmpdir(), 'store-')), 'cad.db');

// L10 T6 C1, C2, C3, C10: a task's outcome is what its owner wrote, never a success derived from its records.
it('reports a task as its owner left it: not recorded, running, failed with its reason, running again', () => {
  const s = new CadStore(dbPath());
  s.task('r', { prompt: 'Plate 10 mm by 10 mm by 2 mm.' });
  expect(s.manifest('r')!.outcome).toBe('not recorded');
  s.task('r', { outcome: 'running' });
  expect(s.manifest('r')!.outcome).toBe('running');
  s.task('r', { outcome: 'failed', error: 'stopped after 12 operations without finishing' });
  expect(s.manifest('r')).toMatchObject({ outcome: 'failed', errors: [{ operation: null, code: 'task_failed', message: 'stopped after 12 operations without finishing' }] });
  s.task('r', { outcome: 'asks' });
  s.task('r', { outcome: 'running' }); // the answer starts it again
  expect(s.manifest('r')).toMatchObject({ outcome: 'running', errors: [] });
  s.close();
});

it('marks a task the server stopped during as interrupted when the store opens again', () => {
  const path = dbPath();
  const s = new CadStore(path);
  s.task('r', { prompt: 'x', outcome: 'running' });
  s.task('done', { prompt: 'y', outcome: 'succeeded' });
  s.close();
  const again = new CadStore(path);
  expect(again.manifest('r')!.outcome).toBe('interrupted');
  expect(again.manifest('done')!.outcome).toBe('succeeded');
  again.close();
});

// L10 T6 C4: a recovery is a document reloaded from its checkpoint, so a failed or missing reload is not one.
it('counts a recovery only when the checkpoint was reloaded', () => {
  const s = new CadStore(dbPath());
  const now = new Date().toISOString();
  const close = (rowId: string, restore: unknown) => {
    const row = { rowId, opId: rowId, docId: 'd' };
    s.insertOperation(row, 'r', { type: 'extrude' });
    s.commit(row, 'failed', { revisionBefore: 0, revisionAfter: 0, command: {}, result: {}, validation: { restore }, approval: {},
      error: { code: 'worker_crashed', message: 'x' }, artifacts: [], started: now, ended: now });
  };
  close('a', { valid: true });
  close('b', { error: 'Error: the worker stopped' });
  close('c', null);
  expect(s.manifest('r')!.recoveries).toBe(1);
  s.close();
});
