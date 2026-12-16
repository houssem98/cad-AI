import { ModelError, type Complete } from '../model/modelClient';

// L5 T2: a request becomes a typed spec with explicit units, or a question. A missing or contradictory dimension is asked for,
// never guessed (docs/LOOP_CONVENTIONS.md I12). The model only lists what the request states; code converts and decides.
const MM = { mm: 1, cm: 10, m: 1000, in: 25.4 } as const;
export type Unit = keyof typeof MM;
export interface Dimension { name: string; value: number; unit: Unit; mm: number }
// envelope_mm: the overall size the request states outright, which the finished part must measure (I3); assumptions: the
// drafting conventions the spec relied on, shown to the user (roadmap: never infer "without communicating uncertainty").
export interface Spec { part: string; dimensions: Dimension[]; envelope_mm: number[] | null; assumptions: string[] }
export type SpecResult = { kind: 'spec'; spec: Spec } | { kind: 'asks'; question: string; missing: string[] };

export const SPEC_PROMPT = `You turn a request for one mechanical part into a JSON spec. Reply with JSON only, in this shape:
{"part": "<what the part is>", "dimensions": [{"name": "<what it measures>", "value": <number>, "unit": "mm" | "cm" | "m" | "in"}], "missing": ["<name>"], "envelope": {"values": [<number>, <number>, <number>], "unit": "mm" | "cm" | "m" | "in"} | null, "assumptions": ["<convention>"]}
List every dimension the request states, in the unit it states; write fractions such as 1/4 in as 0.25.
Put in "missing" only a dimension without which the part's geometry cannot be built, and never assume a default or a typical value for one.
These drafting conventions are not missing dimensions: edges are sharp unless rounding or chamfering is asked for; a hole goes through unless a depth is given; holes on a bolt circle are evenly spaced, the first on the +X axis; a hole "N in from both edges" has its centre N from each of the two nearest edges; material, finish and tolerances are not dimensions; the part's position and orientation are free.
Put in "assumptions" each of those conventions the part relies on, in a few words.
"envelope" is the part's overall size along its three axes when the request states all three outright (a disk: diameter, diameter, thickness); otherwise null.
If stated dimensions contradict each other, put the conflict in "missing".`;

// Code, not the prompt, refuses a unitless dimension: the recorded model read "plate 100 by 60 by 5" as millimetres (T2),
// and one stated unit elsewhere must not cover it (council C3). Every number must carry a unit, alone or at the end of an
// "a x b x c unit" chain, unless it is a thread size (M6), a count ("4 holes") or zero; "in" before "each", "from" and the like is a word.
const UNIT = String.raw`(?:mm|cm|m|inch(?:es)?|in(?!\s+(?:each|every|the|a|an|from|to|of|at)\b)|millimet(?:er|re)s?|centimet(?:er|re)s?|met(?:er|re)s?|")(?![a-z])`;
const NUM = String.raw`\d+(?:\.\d+)?(?:\/\d+)?`;
const WITH_UNIT = new RegExp(String.raw`(?:${NUM}\s*(?:x|×|by|and)\s*)*${NUM}\s*${UNIT}`, 'gi');
// An alloy or steel grade named with its material (aluminium 6061, 6061-T6 aluminum, AISI 304) is no dimension (L12 T7); a grade
// has three digits or more, so a short bare number after a material word still asks.
const MATERIAL = String.raw`(?:alumin(?:i)?um|steel|stainless|brass|bronze|copper|titanium|alloy|aisi|sae)`;
const GRADE = new RegExp(String.raw`\b${MATERIAL}\s+\d{3,}[a-z0-9-]*|\b\d{3,}(?:-[a-z0-9]+)?\s+${MATERIAL}\b`, 'gi');
export const unitless = (request: string) => /\d/.test(request.replace(/\bM\d+(?:\.\d+)?\b/g, ' ').replace(WITH_UNIT, ' ').replace(GRADE, ' ').replace(/\b\d+\s+[a-z]+s\b/gi, ' ')
  .replace(/\b0(?:\.0+)?\b/g, ' ')); // zero is zero in every unit (L15 T3: "from z = 0 to z = 100 mm")

export const UNIT_QUESTION = { kind: 'asks' as const, missing: ['unit'], question: 'What unit is each dimension in: mm, cm, m or in?' };

export async function extractSpec(request: string, complete: Complete): Promise<SpecResult> {
  if (unitless(request)) return UNIT_QUESTION;
  const { text } = await complete({ json: true, maxTokens: 500, messages: [{ role: 'system', content: SPEC_PROMPT }, { role: 'user', content: request }] });
  let raw: any;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new ModelError('the model returned no JSON spec');
  }
  const ok = (d: any) => typeof d?.name === 'string' && Number.isFinite(d.value) && d.value > 0 && Object.hasOwn(MM, d.unit);
  const env = raw?.envelope;
  const envOk = env == null || (Array.isArray(env.values) && env.values.length === 3 && env.values.every((v: any) => Number.isFinite(v) && v > 0) && Object.hasOwn(MM, env.unit));
  if (typeof raw?.part !== 'string' || !Array.isArray(raw.dimensions) || !Array.isArray(raw.missing) || !raw.dimensions.every(ok) || !envOk)
    throw new ModelError('the model returned a spec that is not in the typed shape');
  const missing = raw.missing.map(String).filter((s: string) => s.trim());
  if (!raw.dimensions.length && !missing.length) missing.push('dimensions');
  if (missing.length) return { kind: 'asks', missing, question: `What ${missing.length > 1 ? 'are' : 'is'} the ${missing.join(', ')} of the ${raw.part || 'part'}?` };
  const mm = (v: number, u: Unit) => +(v * MM[u]).toFixed(6);
  const dimensions = raw.dimensions.map((d: any) => ({ name: d.name, value: d.value, unit: d.unit, mm: mm(d.value, d.unit) }));
  return { kind: 'spec', spec: { part: raw.part, dimensions, envelope_mm: env ? env.values.map((v: number) => mm(v, env.unit)) : null,
    assumptions: Array.isArray(raw.assumptions) ? raw.assumptions.map(String).filter((s: string) => s.trim()) : [] } };
}

// L15 T4 C1: an assembly request becomes its parts, each with the overall size and height range the request states, or a question.
// A missing or contradictory dimension is asked for, never guessed (I12), as for one part.
export interface AssemblyPart { name: string; envelope_mm: number[] | null; z_mm: number[] | null }
export type AssemblySpecResult = { kind: 'assembly'; parts: AssemblyPart[] } | { kind: 'asks'; question: string; missing: string[] };

export const ASSEMBLY_SPEC_PROMPT = `You turn a request for an assembly of mechanical parts into a JSON spec. Reply with JSON only, in this shape:
{"parts": [{"name": "<the part's name>", "envelope": {"values": [<number>, <number>, <number>], "unit": "mm" | "cm" | "m" | "in"} | null, "z": {"from": <number>, "to": <number>, "unit": "mm" | "cm" | "m" | "in"} | null}], "missing": ["<what is missing>"]}
List each separate part the request names, once; a request for one part that only mentions an assembly lists that one part.
"envelope" is the part's overall size along its three axes when the request states all three (a rod: diameter, diameter, length; a ring: outside diameter, outside diameter, width); otherwise null.
"z" is the range of heights the part occupies when the request states it; otherwise null.
Put in "missing" each dimension without which a part's geometry cannot be built, and each pair of stated dimensions that contradict each other, naming both values. Never assume a default or a typical value.`;

export async function extractAssemblySpec(request: string, complete: Complete): Promise<AssemblySpecResult> {
  if (unitless(request)) return UNIT_QUESTION;
  const { text } = await complete({ json: true, maxTokens: 600, messages: [{ role: 'system', content: ASSEMBLY_SPEC_PROMPT }, { role: 'user', content: request }] });
  let raw: any;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new ModelError('the model returned no JSON spec');
  }
  const unit = (u: any) => Object.hasOwn(MM, u);
  const envOk = (e: any) => e == null || (Array.isArray(e.values) && e.values.length === 3 && e.values.every((v: any) => Number.isFinite(v) && v > 0) && unit(e.unit));
  const zOk = (z: any) => z == null || (Number.isFinite(z.from) && Number.isFinite(z.to) && unit(z.unit));
  if (!Array.isArray(raw?.parts) || !Array.isArray(raw.missing) || !raw.parts.every((p: any) => typeof p?.name === 'string' && p.name.trim() && envOk(p.envelope) && zOk(p.z)))
    throw new ModelError('the model returned an assembly spec that is not in the typed shape');
  const missing = raw.missing.map(String).filter((s: string) => s.trim());
  if (missing.length) return { kind: 'asks', missing, question: `What ${missing.length > 1 ? 'are' : 'is'} the ${missing.join(', ')}?` };
  const mm = (v: number, u: Unit) => +(v * MM[u]).toFixed(6);
  return { kind: 'assembly', parts: raw.parts.map((p: any) => ({ name: p.name.trim(),
    envelope_mm: p.envelope ? p.envelope.values.map((v: number) => mm(v, p.envelope.unit)) : null,
    z_mm: p.z ? [mm(p.z.from, p.z.unit), mm(p.z.to, p.z.unit)].sort((a, b) => a - b) : null })) };
}
