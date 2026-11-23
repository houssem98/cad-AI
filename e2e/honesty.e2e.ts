import { expect, test, type Page } from '@playwright/test';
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
const BACKED = ['AI CAD Agent', 'CAD Workspace', 'Drawing-to-CAD', 'Drawing Automation', 'Automation Studio', 'Background Tasks', 'Knowledge Hub'];
// Screens of fixed samples, labelled. L10 T8 brought back the eight that T2 and T5a had deleted, at the human's request,
// until each gets its own loop (docs/roadmap/REMOVED_FEATURES.md in the program repo).
const LABELLED = ['Assembly Intelligence', 'Engineering Copilot', 'Overview', 'Text-to-CAD', 'Simulation Intelligence',
  'Verification Center', 'Reverse Engineering', 'Projects', 'Integrations', 'Administration'];

// One record in each backed list, so the walk reads screens that show records, not only their loading or empty states (L10 T6 C8).
async function seed(page: Page) {
  const list = (pattern: string, json: unknown[]) => page.route(pattern, (r) => (r.request().method() === 'GET' ? r.fulfill({ json }) : r.continue()));
  await list('**/api/knowledge', [{ source: 'plate-notes.md', chunks: 3 }]);
  await list('**/api/workflows', [{ id: 'plate', name: 'Plate', version: 1, params: [{ name: 'length', unit: 'mm', default: 100 }],
    steps: [{ id: 'p', type: 'new_part', params: { name: 'plate' } }] }]);
  await list('**/api/jobs', [{ id: 'seed-1', type: 'text2cad', input: { request: 'Plate 100 x 60 x 5 mm' }, state: 'RUNNING', result: null, error: null,
    createdAt: new Date().toISOString() }]);
}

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
