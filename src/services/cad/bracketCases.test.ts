import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { BRACKET } from './bracket';

// L13 T5 (council C7, C11): the cases registered in L13 T1 are unchanged, and each follows the file's own oracle formula.
const text = readFileSync(new URL('./bracketCases.json', import.meta.url), 'utf8');
const { cases } = JSON.parse(text);

it('keeps the 30 cases registered in L13 T1 byte for byte', () => {
  expect(createHash('sha256').update(text.replace(/\r\n/g, '\n')).digest('hex')).toBe('bbb91039d3cfcf21aaeb2906d83c76c099603c2ff7886d93756e64be3a110bfe');
  expect(cases).toHaveLength(30);
});

it("gives each case the volume and box of the file's own oracle formula", () => {
  const D0: Record<string, number> = Object.fromEntries(BRACKET.flatMap((o) =>
    Object.entries(o.params).filter(([, v]: [string, any]) => typeof v?.value === 'number').map(([k, v]: [string, any]) => [`${o.id}.${k}`, v.value])));
  const overlap = (a: number[], b: number[]) => Math.max(0, Math.min(a[1], b[1]) - Math.max(a[0], b[0]));
  for (const c of cases) {
    const p: Record<string, number> = { ...D0, [c.parameter]: c.value_mm };
    const [L, W, T, O, F, G, H, D, R] = ['b1.width', 'b1.height', 'b2.depth', 'b3.offset', 'b3.width', 'b3.height', 'b4.depth', 'b5.diameter', 'b6.radius'].map((k) => p[k]);
    const xb = [40 - L / 2, 40 + L / 2], yb = [25 - W / 2, 25 + W / 2], xf = [3 - F / 2, 3 + F / 2], yf = [25 - G / 2, 25 + G / 2];
    const oz = Math.max(0, Math.min(T, O + H) - Math.max(0, O));
    const volume = L * W * T + F * G * H - overlap(xb, xf) * overlap(yb, yf) * oz - 4 * Math.PI * (D / 2) ** 2 * T - 2 * (R ** 2 - (Math.PI * R ** 2) / 4) * T;
    const box = { min: { x: Math.min(xb[0], xf[0]), y: Math.min(yb[0], yf[0]), z: 0 }, max: { x: Math.max(xb[1], xf[1]), y: Math.max(yb[1], yf[1]), z: Math.max(T, O + H) } };
    expect(Math.abs(c.volume_mm3 - volume), c.id).toBeLessThanOrEqual(1e-6);
    for (const end of ['min', 'max'] as const) for (const k of ['x', 'y', 'z'] as const) expect(Math.abs(c.bbox_mm[end][k] - box[end][k]), `${c.id} ${end}.${k}`).toBeLessThanOrEqual(1e-6);
  }
});
