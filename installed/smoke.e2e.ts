import { _electron as electron, expect, test } from '@playwright/test';
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';

// L8 T4: installs the NSIS build silently into a fresh folder, launches the installed app, builds a part through its own
// server and kernel, and checks what an install must not do; then uninstalls and checks nothing is left. Python with
// build123d is a prerequisite on the machine; the installer does not bundle it.
const RELEASE = join(import.meta.dirname, '..', 'release');
const PORT = '3907'; // not the dev server's 3000
const KEY = /sk-[A-Za-z0-9]{20,}|AIza[0-9A-Za-z_-]{35}/;
// An editor's extension host sets ELECTRON_RUN_AS_NODE, which would start the app as plain Node; a double-click never has it.
const { ELECTRON_RUN_AS_NODE: _, ...base } = process.env;
const files = (dir: string): string[] => readdirSync(dir, { recursive: true, encoding: 'utf8' }).map((f) => join(dir, f)).filter((f) => statSync(f).isFile());
const exits = (exe: string, env: object, ms: number) => new Promise<boolean>((resolve) => {
  const p = spawn(exe, [], { env: env as NodeJS.ProcessEnv });
  const t = setTimeout(() => { p.kill(); resolve(false); }, ms);
  p.on('exit', () => { clearTimeout(t); resolve(true); });
});
const running = () => execFileSync('tasklist', ['/FI', 'IMAGENAME eq cad-AI.exe', '/NH'], { encoding: 'utf8' }).includes('cad-AI.exe');
// A launch that quits at once failed under load and passed alone (L16 T5, L17 T1, L17 T2): name what ran before each launch, so
// the next failure tells another instance holding the single-instance lock from a crash.
const before = (n: number) => console.log(`cad-AI.exe before launch ${n}: ${execFileSync('tasklist', ['/FI', 'IMAGENAME eq cad-AI.exe', '/NH'], { encoding: 'utf8' }).trim()}`);
// No other copy ran and no lock line was printed (L17 T2 gate 3): Chromium's log (ELECTRON_ENABLE_LOGGING) and the exit code say why it quit.
const launch = async (n: number, exe: string, env: object) => {
  before(n);
  const a = await electron.launch({ executablePath: exe, env: { ...env, ELECTRON_ENABLE_LOGGING: '1' } as Record<string, string> });
  a.process().once('exit', (code, signal) => console.log(`cad-AI launch ${n} exited: code ${code}, signal ${signal}`));
  return a;
};
const stops = async () => { for (let i = 0; i < 20 && running(); i++) await new Promise((r) => setTimeout(r, 500)); return !running(); };
const registered = () => {
  try { return execFileSync('reg', ['query', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall', '/s', '/f', 'cad-AI', '/d'], { encoding: 'utf8' }).includes('cad-AI'); }
  catch { return false; } // reg exits 1 when nothing matches
};

test('the installer installs an app that builds a part over its own local server, and uninstalls cleanly', async () => {
  const setup = existsSync(RELEASE) ? readdirSync(RELEASE).find((f) => /Setup.*\.exe$/.test(f)) : undefined;
  expect(setup, 'no installer in release/: run npm run dist').toBeTruthy();
  const dir = mkdtempSync(join(tmpdir(), 'cad-installed-'));
  const data = mkdtempSync(join(tmpdir(), 'cad-installed-data-'));
  const exe = join(dir, 'cad-AI.exe');
  const env = { ...base, PORT, CAD_DATA_DIR: data, MODEL_MODE: 'replay' };
  execFileSync(join(RELEASE, setup!), ['/S', `/D=${dir}`]); // NSIS wants /D= last and unquoted
  let app: Awaited<ReturnType<typeof electron.launch>> | undefined;
  let blocker: ReturnType<typeof createServer> | undefined;
  try {
    expect(existsSync(exe)).toBe(true);
    const packaged = join(dir, 'resources', 'app');
    expect(existsSync(join(packaged, 'src/services/agent/recordings/spend.json')), 'the spend counter ships with the code (council X4)').toBe(false);
    expect(files(join(packaged, 'src')).filter((f) => /\.test\.tsx?$/.test(f)), 'a test file ships in the installer (L12 T0)').toEqual([]);
    const keyed = files(packaged).filter((f) => !f.includes(`${join('app', 'node_modules')}`) && KEY.test(readFileSync(f, 'latin1')));
    expect(keyed, 'a key shape in the installed files (council X13)').toEqual([]);

    // The one-click installer starts the app itself as it finishes, through explorer, so with none of this test's env. That copy
    // holds the single-instance lock and the launch below would quit at once, a race the test lost more often under load (L15 T1).
    for (let i = 0; i < 20 && !running(); i++) await new Promise((r) => setTimeout(r, 500));
    execFileSync('powershell', ['-NoProfile', '-Command', `Get-Process cad-AI -ErrorAction SilentlyContinue | Where-Object { $_.Path -like '*\\${basename(dir)}\\cad-AI.exe' } | Stop-Process -Force -ErrorAction SilentlyContinue; exit 0`]);
    expect(await stops(), 'the copy the installer started is still running').toBe(true);

    app = await launch(1, exe, env);
    expect(await app.evaluate(({ app: a }) => a.getPath('userData'))).toMatch(/[\\/]cad-AI$/); // council X15
    const win = await app.firstWindow();
    await expect(win).toHaveTitle(/MechForge AI/, { timeout: 120_000 });
    expect(win.url()).toBe(`http://127.0.0.1:${PORT}/`);
    // The installed app's own kernel builds a part, on recorded model answers (council X3).
    const chat = win.locator('[data-panel="chat"]');
    await chat.getByRole('textbox', { name: 'Message' }).fill('Plate 100 mm by 60 mm by 5 mm.');
    await chat.getByRole('button', { name: 'Send', exact: true }).click();
    await expect(chat.getByTestId('agent-request').last().getByTestId('report')).toContainText('30000 mm3', { timeout: 120_000 });
    expect(readFileSync(join(data, 'operations.log'), 'utf8')).toContain('"status":"succeeded"');
    // A second launch leaves the first one alone (council X2).
    expect(await exits(exe, env, 30_000), 'a second instance kept running').toBe(true);
    expect(await win.evaluate(async () => (await fetch('/api/jobs')).status)).toBe(200);
    await app.close();
    app = undefined;
    // close() waits for the main process only; a relaunch while its helpers or server still run can quit with no window, the
    // likely cause of "Target page, context or browser has been closed" and "session closed" under load (L16 T5, L17 T1).
    expect(await stops(), 'the first launch is still running').toBe(true);

    // Another program on the port: the window says so instead of showing it, and the app stays open (council X16).
    blocker = createServer((_q, r) => r.end('<title>someone else</title>')).listen(Number(PORT), '127.0.0.1');
    app = await launch(2, exe, env);
    await expect(await app.firstWindow()).toHaveTitle('cad-AI could not start', { timeout: 120_000 });
  } finally {
    await app?.close();
    blocker?.close();
    execFileSync(join(dir, 'Uninstall cad-AI.exe'), ['/S', `_?=${dir}`]); // _?= runs the uninstaller in place, so it is done when it exits
    expect(existsSync(exe), 'the uninstaller left the app').toBe(false);
    expect(registered(), 'the uninstaller left its registry entry').toBe(false);
    expect(existsSync(join(process.env.LOCALAPPDATA!, 'react-example-updater')), 'the uninstaller left the installer copy (council K4)').toBe(false);
    expect(await stops(), 'a cad-AI process is still running').toBe(true);
    rmSync(dir, { recursive: true, force: true }); // the in-place uninstaller itself stays behind under _?=
    rmSync(data, { recursive: true, force: true });
  }
});
