import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { modelClient } from '../model/modelClient';
import { extractSpec } from './spec';

// Responses were recorded once from the live model (MODEL_RECORD=1 with DEEPSEEK_API_KEY set); the gate only replays them.
const DIR = fileURLToPath(new URL('./recordings/', import.meta.url));
const complete = modelClient({ mode: process.env.MODEL_RECORD ? 'record' : 'replay', recordings: DIR, spendFile: `${DIR}spend.json`, capUsd: 3, key: process.env.DEEPSEEK_API_KEY });
const asks = async (request: string) => {
  const r = await extractSpec(request, complete);
  expect(r.kind, JSON.stringify(r)).toBe('asks');
  return r as Extract<typeof r, { kind: 'asks' }>;
};

describe('spec extraction on recorded responses', () => {
  it('asks for dimensions when a request gives none', async () => {
    expect((await asks('make a bracket')).question).toMatch(/\?$/);
  });

  it('asks when a request gives numbers with no unit', async () => {
    expect((await asks('plate 100 by 60 by 5')).missing.join(' ')).toMatch(/unit/i);
  });

  it('asks for the unit when any dimension lacks one, before calling the model (council C3)', async () => {
    const never: typeof complete = async () => { throw new Error('the model was called'); };
    for (const request of ['Plate 100 by 60 by 5 with 4 holes, 1 in each corner.', 'Plate 100 by 60 by 5 with 2 M6 holes.', 'Plate 100 mm by 60 by 5.', 'Plate 100 by 60 by 5, holes 10 in from each edge.']) {
      const r = await extractSpec(request, never);
      expect(r.kind, request).toBe('asks');
    }
    for (const request of ['A 200 x 100 x 10 mm plate with four 9 mm holes, each 15 mm in from both edges.', 'Rectangular bar 1 in x 1/2 in x 12 in.', 'Plate 100 mm by 60 mm by 5 mm with 2 M6 holes.', 'A 1 inch cube.'])
      await expect(extractSpec(request, never), request).rejects.toThrow('the model was called');
  });

  // L12 T7: the human's bracket request was asked for units; an alloy grade is no dimension, and "20 and 60 mm" states its unit
  // as "20 x 60 mm" does. A number a material word does not name, or a list with no unit, still asks.
  it('reads an alloy grade and an "a and b unit" list as stated, and still asks for a bare number (L12 T7)', async () => {
    const never: typeof complete = async () => { throw new Error('the model was called'); };
    for (const request of ['Plate 100 by 60 and 5.', 'Aluminium 100 by 60 by 5.', 'Steel plate 100 by 60 by 5 mm with holes at 20 and 60.'])
      expect((await extractSpec(request, never)).kind, request).toBe('asks');
    for (const request of ["L-bracket in aluminium 6061: base plate 80 mm by 50 mm by 6 mm; an upright wall 6 mm thick and 50 mm wide rising 44 mm above the base at one 50 mm end; four 6.6 mm through holes in the base at 20 and 60 mm along its length and 12.5 and 37.5 mm across; 5 mm fillets on the base's two outer vertical corners.",
      'Plate 100 mm by 60 mm by 5 mm in 6061-T6 aluminum.', 'A 50 mm cube of AISI 304 stainless steel.'])
      await expect(extractSpec(request, never), request).rejects.toThrow('the model was called');
  });

  // L15 T3: zero is zero in every unit, so "from z = 0 to z = 100 mm" states its unit; any other bare number still asks.
  it('reads a bare zero as stated, and still asks for any other bare number (L15 T3)', async () => {
    const never: typeof complete = async () => { throw new Error('the model was called'); };
    for (const request of ['Plate 100 mm by 60 mm by 0.5.', 'A rod from z = 0 to z = 10.', 'A 20 mm rod from z = 0 to z = 100 mm with a 05 hole.'])
      expect((await extractSpec(request, never)).kind, request).toBe('asks');
    for (const request of ['A shaft 20 mm in diameter on the Z axis from z = 0 to z = 100 mm.', 'A 10 mm cube offset 0.0 from the origin.'])
      await expect(extractSpec(request, never), request).rejects.toThrow('the model was called');
  });

  it('names the drafting conventions it relied on (council C8)', async () => {
    const r = await extractSpec('Disk 60 mm in diameter and 5 mm thick with four 5 mm holes on a 40 mm bolt circle.', complete);
    expect(r.kind, JSON.stringify(r)).toBe('spec');
    if (r.kind === 'spec') expect(r.spec.assumptions.join(' ')).toMatch(/bolt|spac|axis|angle/i);
  });

  it('asks when stated dimensions contradict each other', async () => {
    await asks('A 40 mm cube that is 60 mm tall.');
  });

  it('keeps the stated unit and converts inches to mm exactly', async () => {
    const r = await extractSpec('plate 4 in by 3 in by 0.25 in', complete);
    expect(r.kind, JSON.stringify(r)).toBe('spec');
    if (r.kind !== 'spec') return;
    expect(r.spec.dimensions.map((d) => d.unit)).toEqual(['in', 'in', 'in']);
    expect(r.spec.dimensions.map((d) => d.mm).sort((a, b) => a - b)).toEqual([6.35, 76.2, 101.6]);
    expect([...r.spec.envelope_mm!].sort((a, b) => a - b)).toEqual([6.35, 76.2, 101.6]);
  });
});
