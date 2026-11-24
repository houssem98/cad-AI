import express from 'express';
import { mkdtempSync } from 'node:fs';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { engineConfig, Executor } from '../cad/executor';
import { modelClient } from '../model/modelClient';
import { agentRoutes } from './routes';

const DIR = fileURLToPath(new URL('./recordings/', import.meta.url));
let ex: Executor | undefined, server: Server | undefined;
afterEach(() => { server?.close(); ex?.close(); });

describe('the adapter the server runs (L12 T1)', { timeout: 600000 }, () => {
  it('is the kernel unless the configuration names FreeCAD and its Python', () => {
    expect(engineConfig({})).toEqual({ workerArgs: ['--adapter', 'kernel'], python: undefined });
    expect(engineConfig({ CAD_PYTHON: 'py' })).toEqual({ workerArgs: ['--adapter', 'kernel'], python: 'py' });
    expect(engineConfig({ CAD_ADAPTER: 'freecad', FREECAD_PYTHON: 'fc' })).toEqual({ workerArgs: ['--adapter', 'freecad'], python: 'fc' });
    expect(() => engineConfig({ CAD_ADAPTER: 'freecad' })).toThrow(/FREECAD_PYTHON/);
    expect(() => engineConfig({ CAD_ADAPTER: 'double' })).toThrow(/must be kernel or freecad/);
  });

  it('runs a recorded request on the FreeCAD worker, and every record names freecad and its version', async () => {
    expect(process.env.FREECAD_PYTHON, "set FREECAD_PYTHON to FreeCAD's bundled python.exe (L11 T1); this test fails rather than skips").toBeTruthy();
    const dir = mkdtempSync(join(tmpdir(), 'freecad-routes-'));
    // CAD_PYTHON is left as it is: the configuration alone picks FreeCAD's interpreter.
    ex = await Executor.open({ dbPath: join(dir, 'cad.db'), dataDir: dir, ...engineConfig({ CAD_ADAPTER: 'freecad', FREECAD_PYTHON: process.env.FREECAD_PYTHON }), deadlineMs: () => 120000 });
    const complete = modelClient({ mode: 'replay', recordings: DIR, spendFile: join(dir, 'spend.json'), capUsd: 3 });
    const app = express();
    app.use(express.json());
    app.use(agentRoutes(ex, complete).router);
    server = app.listen(0, '127.0.0.1');
    await new Promise((r) => server!.once('listening', r));
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const text = 'Plate 100 mm by 60 mm by 5 mm.';
    const { id } = await (await fetch(`${base}/api/requests`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text }) })).json();
    const reader = (await fetch(`${base}/api/requests/${id}/events`)).body!.getReader(); // the stream stays open after done
    let events = '';
    while (!events.includes('event: done')) {
      const c = await reader.read();
      if (c.done) break;
      events += Buffer.from(c.value).toString();
    }
    await reader.cancel();
    expect(events).toMatch(/event: done\ndata: \{"status":"succeeded"/);
    const m = await (await fetch(`${base}/api/requests/${id}/manifest`)).json();
    expect(m.engine).toMatchObject({ adapter: 'freecad', cadVersion: expect.stringMatching(/^FreeCAD \d+\.\d+\.\d+$/) });
    expect(m.verification.volume_mm3).toBeCloseTo(30000, 3);
    expect(m.operations.length).toBeGreaterThan(0);
    for (const o of m.operations) expect(ex.store.record(o.operation).executionResult.engine, o.type).toEqual(m.engine);
  });
});
