import { expect, test, type Page } from '@playwright/test';
import { femVerdict } from '../src/services/jobs/femVerdict';
import { servePlate } from './helpers';

// Claims that no record backs: a live CAD connection, a kernel or verification result, a fabricated engine log.
const FALSE_CLAIM = new RegExp([
  'Bridge Connected', 'SolidWorks Bridge', 'Parasolid', 'Dimensions verified', 'All Checks Passed', 'CERTIFIED PASS', 'Euler genus',
  'Euler check verified', 'Manifold Watertight', 'verified B-Rep', 'Rebuild OK', 'bidirectionally linked', 'Hash: 0x', 'FeatID',
  'Von Mises max stress', 'Invariants Verified', 'Connected to local SolidWorks', 'Integrity Verified', 'Checksum Verified',
  'Operation completed successfully', 'geometric constraints verified', 'Dispatching COM', 'SOC2', 'ISO 27001',
  'Validated Physics', 'standards retrieval', 'Unlimited CAD',
].join('|'), 'i');

async function noClaims(page: Page, where: string, check = expect) {
  const text = await page.locator('body').innerText();
  check(text.match(FALSE_CLAIM)?.[0] ?? null, `false claim on ${where}`).toBeNull();
}

async function walk(page: Page) {
  await noClaims(page, 'first paint');
  for (const tab of ['Feature Tree', 'BOM', 'Properties', 'Verification Results', 'Task Progress', 'Logs', 'Operation History']) {
    await page.getByRole('tab', { name: tab }).click();
    await noClaims(page, tab);
  }
  await page.getByRole('button', { name: 'Notifications' }).click();
  await noClaims(page, 'notifications');
  await page.getByRole('button', { name: 'Notifications' }).click();
  await page.getByRole('button', { name: 'View Report' }).click();
  await noClaims(page, 'verification report');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Documentation & Shortcuts' }).click();
  await noClaims(page, 'help');
  await page.keyboard.press('Escape');
  // A recorded request through the real server (L5 T5 replaced the demo run this step used to make).
  await page.getByRole('button', { name: 'Plate 100 × 60 × 5 mm' }).click();
  // A finished, successful run (council C15): a failure report must not satisfy this step.
  await expect(page.getByTestId('report').last()).toContainText('30000 mm3', { timeout: 90_000 });
  await noClaims(page, 'after an agent run');
}

test('the default workspace claims nothing that no record backs, and labels its viewport a preview', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('[data-panel="viewport"]').getByText('Preview', { exact: true })).toBeVisible();
  // The organisation, project and user in the top bar are fixed samples (L10 T6 C12).
  await expect(page.getByRole('banner').getByTestId('topbar-demo-label')).toBeVisible();
  await walk(page);
});

// Module screens whose data comes from the server or the kernel. Every other screen shows fixed data and must say so (L10 T2).
const BACKED = ['AI CAD Agent', 'CAD Workspace', 'Drawing-to-CAD', 'Drawing Automation', 'Automation Studio', 'Background Tasks', 'Knowledge Hub',
  'Simulation Intelligence'];
// Screens of fixed samples, labelled. L10 T8 brought back the eight that T2 and T5a had deleted, at the human's request,
// until each gets its own loop (docs/roadmap/REMOVED_FEATURES.md in the program repo).
const LABELLED = ['Assembly Intelligence', 'Engineering Copilot', 'Overview', 'Text-to-CAD',
  'Verification Center', 'Reverse Engineering', 'Projects', 'Integrations', 'Administration'];

// One record in each backed list, so the walk reads screens that show records, not only their loading or empty states (L10 T6 C8).
async function seed(page: Page) {
  const list = (pattern: string, json: unknown[]) => page.route(pattern, (r) => (r.request().method() === 'GET' ? r.fulfill({ json }) : r.continue()));
  await list('**/api/knowledge', [{ source: 'plate-notes.md', chunks: 3 }]);
  await list('**/api/workflows', [{ id: 'plate', name: 'Plate', version: 1, params: [{ name: 'length', unit: 'mm', default: 100 }],
    steps: [{ id: 'p', type: 'new_part', params: { name: 'plate' } }] }]);
  await list('**/api/jobs', [{ id: 'seed-1', type: 'text2cad', input: { request: 'Plate 100 x 60 x 5 mm' }, state: 'RUNNING', result: null, error: null,
    createdAt: new Date().toISOString() }, FEM_DONE, FEM_FAILED, FEM_REFUSED, FEM_RUNNING, FEM_UNCHECKED]);
}

// L16 T3: a FEM job as the fem job type finishes one (L16 T2's cantilever, trimmed), and one it refused. L16 T4 C13: the finished one is
// what the job type's own verdict makes of the solver's record, so the seed cannot drift from what a real job stores.
const row = (size_mm: number, nodes: number, tetra: number, q: number, tip: number, s: number) => ({ size_mm, nodes, tetra, order: 2, quality: { min: q, mean: 0.78 },
  solved: true, tip_deflection_mm: tip, mid_span_stress_MPa: [{ side: 'z-min', value: -s }, { side: 'z-max', value: s }] });
const I = (10 * 10 ** 3) / 12;
const RAW = { part: { path: 'beam.step', sha256: 'c0ffee'.repeat(10) + 'beef', volume_mm3: 10000, bbox_mm: { min: [0, 0, 0], max: [100, 10, 10] } },
  units: { length: 'mm', force: 'N', stress: 'MPa' }, material: { name: 'steel', E_MPa: 210000, nu: 0.3, yield_MPa: 250 },
  constraints: [{ type: 'fixed', side: 'x-min', faces: ['Face1'] }], loads: [{ type: 'force', side: 'x-max', N: 100, direction: '-z', faces: ['Face2'] }],
  mesh: [row(4, 2356, 1131, 0.392, 0.190294, 30.003), row(2.5, 6581, 3564, 0.393, 0.190424, 30.0), row(1.5, 25651, 15543, 0.338, 0.190557, 30.0)],
  solver: { name: 'CalculiX', version: '2.22', mesher: 'Gmsh 4.15.0', cad: 'FreeCAD 1.1.4' },
  assumptions: ['linear elastic material, small displacements, static load', 'no safety factor is applied: the stresses are as computed'],
  analytic: { case: 'cantilever', L_mm: 100, b_mm: 10, h_mm: 10, I_mm4: I, tip_deflection_mm: (100 * 100 ** 3) / (3 * 210000 * I),
    mid_span_stress_MPa: (6 * 100 * 50) / (10 * 10 ** 2), formulas: ['tip deflection = F·L³/(3·E·I)'] },
  artifact: { kind: 'frd', path: 'x.frd', sha256: 'a', bytes: 1 } };
const verdict = femVerdict(RAW);
if (!verdict.verified) throw new Error(`the FEM seed does not pass the job type's verdict: ${verdict.error?.message}`);
const at = new Date().toISOString();
const FEM_DONE = { id: 'seed-fem', type: 'fem', input: { step: 'beam.step' }, state: 'COMPLETED', error: null, createdAt: at, result: verdict.result };
const FEM_FAILED = { id: 'seed-fem-failed', type: 'fem', input: { step: 'beam.step' }, state: 'FAILED', createdAt: at,
  result: { ...FEM_DONE.result, material: { name: 'unchecked alloy', E_MPa: 1, nu: 0.3 } }, error: { code: 'verification_failed', message: 'no' } };
// C12: a refused job and a running one are each named, with no numbers. C13: a job marked finished whose record beam theory does not
// back (a hand-edited or older row) shows nothing.
const FEM_REFUSED = { id: 'seed-fem-refused', type: 'fem', input: { step: 'heavy.step' }, state: 'FAILED', createdAt: at, result: null,
  error: { code: 'unsupported', message: 'beam theory puts 600.0 MPa at the fixed end, at or above the material\'s yield 250 MPa' } };
const FEM_RUNNING = { id: 'seed-fem-running', type: 'fem', input: { step: 'running.step' }, state: 'RUNNING', createdAt: at, result: null, error: null };
const FEM_UNCHECKED = { id: 'seed-fem-unchecked', type: 'fem', input: { step: 'off.step' }, state: 'COMPLETED', createdAt: at, error: null,
  result: { ...FEM_DONE.result, material: { ...RAW.material, name: 'unbacked alloy' }, analytic: { ...FEM_DONE.result.analytic, within: false } } };

test('every module screen claims nothing that no record backs, and a screen of fixed samples says so', async ({ page }) => {
  await seed(page);
  await page.goto('/');
  const nav = page.getByRole('navigation', { name: 'Modules' });
  const names = (await nav.getByRole('button').allInnerTexts()).map((s) => s.trim());
  expect([...names].sort()).toEqual([...BACKED, ...LABELLED].sort());
  for (const name of names) {
    await nav.getByRole('button', { name, exact: true }).click();
    await expect(page.locator('[data-testid$="-loading"], [data-testid$="-empty"]'), `${name} still loading or empty`).toHaveCount(0);
    await noClaims(page, name, expect.soft);
    if (!BACKED.includes(name)) await expect.soft(page.locator('main').getByTestId('demo-label'), `${name} shows fixed data with no demo label`).toBeVisible();
  }
  // L16 T3: the simulation screen shows a finished FEM job with what it rests on, never a job that failed, and no formula of its own.
  await nav.getByRole('button', { name: 'Simulation Intelligence', exact: true }).click();
  const sim = page.locator('main');
  await expect(sim.getByTestId('fem-result')).toHaveCount(1);
  for (const t of ['steel', 'E 210000 MPa', 'ν 0.3', '100 N', 'x-min', 'CalculiX 2.22', 'Gmsh 4.15.0', '0.190557 mm', '0.190476 mm', '+0.04 %', '0.07 %',
    'no safety factor is applied: the stresses are as computed', 'F·L³/(3·E·I)']) await expect(sim.getByText(t, { exact: false }).first(), t).toBeVisible();
  await expect(sim.getByText('unchecked alloy')).toHaveCount(0);
  // L16 T4: what beam theory does and does not check (C4), the part it read (C7), yield (C3), and the jobs with no result (C12, C13).
  for (const t of ['Compared with beam theory (cantilever) on the same inputs', 'L 100 × b 10 × h 10 mm', 'I 833.3 mm⁴', 'sha256 c0ffeec0ffeec0ff',
    'yield 250 MPa', 'root stress 60.0 MPa', 'safety factor 4.17']) await expect(sim.getByText(t, { exact: false }).first(), t).toBeVisible();
  await expect(sim.getByTestId('fem-not-checked')).toContainText('Not checked: that the material values belong to the named material');
  await expect(sim.getByTestId('fem-not-checked')).toContainText('that the inputs were meant in mm, N and MPa');
  await expect(sim.getByTestId('fem-running')).toHaveText('running.step: running, no result yet');
  await expect(sim.getByTestId('fem-failed')).toHaveCount(2);
  await expect(sim.getByTestId('fem-failed').filter({ hasText: 'heavy.step' })).toContainText('unsupported: beam theory puts 600.0 MPa');
  await expect(sim.getByText('unbacked alloy')).toHaveCount(0);
  await expect(sim.getByText(/Factor of Safety|Von Mises|Re-Run FEA|Code_Aster/)).toHaveCount(0);
  // At the default inputs (3500 N, 80 mm, 50 × 10 mm) the tip deflects 2.08 mm, more than L/200 = 0.4 mm.
  await nav.getByRole('button', { name: 'Engineering Copilot', exact: true }).click();
  await expect(page.getByText('Exceeds L/200 limit')).toBeVisible();
});

test('with a kernel part loaded the workspace claims nothing beyond its record', async ({ page }) => {
  await servePlate(page);
  await page.goto('/?part=plate');
  await expect(page.locator('[data-panel="viewport"]')).toHaveAttribute('data-status', 'completed');
  await expect(page.getByTestId('verdict')).toHaveText('Kernel inspection: valid solid');
  await walk(page);
});
