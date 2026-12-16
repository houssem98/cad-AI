import { fileURLToPath } from 'node:url';
import type { Executor } from '../cad/executor';
import { modelClient, type Complete } from '../model/modelClient';
import { extractAssemblySpec, extractSpec, type AssemblyPart, type Spec } from './spec';
import { ASSEMBLY_PROMPT, ASSEMBLY_TOOLS, runToolLoop, type LoopResult } from './toolLoop';

// L5 T4: request → spec or question → tool loop → the kernel's verdict. The report is built from execution records only,
// never from the model's text (docs/LOOP_CONVENTIONS.md I3).
const DIR = fileURLToPath(new URL('./recordings/', import.meta.url));
// Live by default, as the eval runner calls it, or as MODEL_MODE says (a job's tests replay); spend joins the recordings' ledger under the human's $3 cap for L5.
const live = () => modelClient({ mode: (process.env.MODEL_MODE as 'live' | 'replay' | 'record' | undefined) ?? 'live', recordings: DIR, spendFile: process.env.CAD_SPEND_FILE ?? `${DIR}spend.json`, capUsd: 3, key: process.env.DEEPSEEK_API_KEY });

export interface Report {
  operations: { record: string; type: string; status: string; error: string | null }[];
  unresolved: { record: string; type: string; error: string | null }[]; // requested operations that failed and were never built
  inspection: any;
  text: string;
}
export type Text2CadResult =
  | { kind: 'part'; report: Report }
  | { kind: 'assembly'; report: Report }
  | { kind: 'asks'; question: string; missing: string[] }
  | { kind: 'failed' | 'cancelled'; message: string; report: Report };
export interface Text2CadContext {
  executor: Executor; document: string; requestId: string; signal?: AbortSignal; complete?: Complete;
  spec?: Spec; // a spec read deterministically (a drawing's), so the model is not asked to transcribe it
  check?: (inspected: { verification: any; result: any }) => string | null; // an exact target's objection to the kernel's inspection
  onEvent?: (type: 'plan' | 'operation' | 'record', data: object) => void;
}

const n = (x: number) => +x.toFixed(3);
const extents = (v: any) => ['x', 'y', 'z'].map((a) => v.bbox_mm.max[a] - v.bbox_mm.min[a]);
const sorted = (xs: number[]) => [...xs].sort((a, b) => a - b);

// A request that speaks of assembling goes to the assembly spec, then, when it names two parts or more, to its own tools and prompt;
// a part request without the word is sent to the model byte for byte as before (L15 T3; the words widened for L15 T4 C7).
export const ASSEMBLY_REQUEST = /\bassembl(?:y|ies|e|ed|es|ing)\b/i;

export async function text2cad(request: string, ctx: Text2CadContext): Promise<Text2CadResult> {
  const complete = ctx.complete ?? live();
  if (!ctx.spec && ASSEMBLY_REQUEST.test(request)) {
    const asm = await extractAssemblySpec(request, complete);
    if (asm.kind === 'asks') return asm;
    if (asm.parts.length > 1) return assembly2cad(request, asm.parts, { ...ctx, complete });
  } // one part that only mentions an assembly is built as a part
  const spec = ctx.spec ? { kind: 'spec' as const, spec: ctx.spec } : await extractSpec(request, complete);
  if (spec.kind === 'asks') return spec;
  const { executor, document } = ctx;
  const envelope = spec.spec.envelope_mm;
  // A "done" stands only when the kernel finds one valid solid of the overall size the request states (I3, council C4).
  const verify = async () => {
    const r = executor.store.document(document) ? await executor.inspect(document) : null;
    const v = r?.verification;
    if (!v) return 'the document does not exist';
    if (!(v.valid && v.counts.solids === 1)) return `the document holds ${v.counts.solids} solids and valid is ${v.valid}`;
    const got = sorted(extents(v)), want = envelope && sorted(envelope);
    if (want && got.some((g, i) => Math.abs(g - want[i]) > 0.05))
      return `the part measures ${got.map(n).join(' × ')} mm, but the request's overall size is ${want.map(n).join(' × ')} mm`;
    return ctx.check?.(r) ?? null;
  };
  const res = await runToolLoop(`Build this part: ${request}\nSpec, lengths also in mm: ${JSON.stringify(spec.spec)}`, { ...ctx, complete, verify });

  const { operations, unresolved, last, inspection, recorded } = summary(res, executor);
  if (res.status === 'done' && inspection?.valid) {
    const assumed = spec.spec.assumptions.length ? ` Assumed: ${spec.spec.assumptions.join('; ')}.` : '';
    const incomplete = unresolved.length ? ` Incomplete: ${unresolved.length} requested operation${unresolved.length > 1 ? 's' : ''} failed and ${unresolved.length > 1 ? 'were' : 'was'} not redone: ${unresolved.map((u) => `${u.type}: ${u.error}`).join('; ')}.` : '';
    // The CAD application that measured, by the record's engine: FreeCAD names its version, the kernel stays "the kernel" (L12 T6 C6).
    const engine = executor.store.record(last!.operationId).executionResult?.engine;
    const measurer = engine?.adapter === 'freecad' ? engine.cadVersion : 'the kernel';
    return { kind: 'part', report: { operations, unresolved, inspection,
      text: `${document}: ${recorded} operations recorded; ${measurer} measures one valid solid, ${n(inspection.volume_mm3)} mm3, ${extents(inspection).map(n).join(' × ')} mm.${incomplete}${assumed}` } };
  }
  return ended(res, operations, unresolved, inspection, recorded);
}

// The records of a tool loop's steps (I3).
function summary(res: LoopResult, executor: Executor) {
  const operations = res.steps.map((s) => {
    const r = executor.store.record(s.operationId);
    return { record: s.operationId, type: r?.requestedOperation?.type ?? s.call.name, status: r?.status ?? 'not recorded', error: r?.errorDetails?.message ?? null };
  });
  // A failed operation stands unless a later one of its type succeeded: after a schema refusal any such success counts (the model
  // fixed its call); after a kernel refusal only the same parameters count (the requested feature itself was built). A part
  // with one standing is reported incomplete, never plainly built (I12; found in the human's T8 drone frame).
  const records = res.steps.map((s) => ({ id: s.operationId, r: executor.store.record(s.operationId) }));
  const unresolved = records.filter(({ r }, i) => r && r.status !== 'succeeded' && !['inspect', 'new_part'].includes(r.requestedOperation.type)
    && !records.slice(i + 1).some(({ r: q }) => q?.status === 'succeeded' && q.requestedOperation.type === r.requestedOperation.type
      && (r.errorDetails?.code === 'validation_failed' || JSON.stringify(q.requestedOperation.params) === JSON.stringify(r.requestedOperation.params))))
    .map(({ id, r }) => ({ record: id, type: r.requestedOperation.type, error: r.errorDetails?.message ?? r.status }));
  const last = [...res.steps].reverse().find((s) => executor.store.record(s.operationId)?.status === 'succeeded');
  const inspection = last ? executor.store.record(last.operationId).validationResult.inspection ?? null : null;
  return { operations, unresolved, last, inspection, recorded: operations.filter((o) => o.status === 'succeeded').length };
}

function ended(res: LoopResult, operations: Report['operations'], unresolved: Report['unresolved'], inspection: any, recorded: number): Text2CadResult {
  if (res.status === 'cancelled') {
    const message = `Cancelled by the user; ${recorded} operations had been recorded.`;
    return { kind: 'cancelled', message, report: { operations, unresolved, inspection, text: message } };
  }
  const why = res.problemFrom === 'kernel' ? `the kernel's last objection: ${res.problem}`
    : res.problemFrom === 'record' ? `the last failed record: ${operations.at(-1)!.type}: ${res.problem}` : `stopped after ${res.steps.length} operations without finishing`;
  const message = `Failed after ${res.failures} failures; ${why}.`;
  return { kind: 'failed', message, report: { operations, unresolved, inspection, text: message } };
}

// L15 T3: an assembly request. Each part is built in its own document, then placed as a component of the request's document, which
// becomes the assembly. A "done" stands only when the application finds a valid assembly whose components are the spec's parts, each
// of the size and height range the request states, and, when the request asks about interference, a check_interference has run on it
// since its last component (I3; L15 T4 C2). Only this request's records on the assembly document itself count (C3).
async function assembly2cad(request: string, parts: AssemblyPart[], ctx: Text2CadContext & { complete: Complete }): Promise<Text2CadResult> {
  const { executor, document, requestId } = ctx;
  const doc = (name: string) => (name === 'assembly' ? document : `${document}-${name}`);
  const route = (name: string, args: any) => ({ document: doc(String(args?.document ?? 'assembly')),
    params: name === 'add_component' && typeof args?.params?.part === 'string' ? { ...args.params, part: doc(args.params.part) } : args?.params ?? null });
  const own = () => executor.store.operationsFor(requestId).filter((o) => o.status === 'succeeded').map((o) => executor.store.record(o.rowId))
    .filter((r) => r?.requestedOperation?.target?.document === document);
  const last = (rs: any[], type: string) => rs.map((r) => r.requestedOperation.type).lastIndexOf(type);
  const verify = async () => {
    const r = executor.store.document(document) ? await executor.inspect(document) : null;
    const v = r?.verification;
    if (!v) return 'the assembly document does not exist';
    const rs = own();
    if (last(rs, 'add_component') < 0) return 'no component has been added to the assembly';
    if (!v.valid) return 'the assembly is not valid';
    const comps: any[] = r.result?.components ?? [];
    if (comps.length !== parts.length) return `the assembly holds ${comps.length} components, but the request names ${parts.length} parts: ${parts.map((p) => p.name).join(', ')}`;
    for (const p of parts) {
      const c = comps.find((x) => x.name.toLowerCase() === p.name.toLowerCase());
      if (!c) return `no component is named ${p.name}; name each component as the request names its part`;
      const got = sorted(extents(c)), want = p.envelope_mm && sorted(p.envelope_mm);
      if (want && got.some((g, i) => Math.abs(g - want[i]) > 0.05)) return `${p.name} measures ${got.map(n).join(' × ')} mm, but the request's size is ${want.map(n).join(' × ')} mm`;
      const z = [c.bbox_mm.min.z, c.bbox_mm.max.z];
      if (p.z_mm && z.some((g, i) => Math.abs(g - p.z_mm![i]) > 0.05)) return `${p.name} occupies z = ${z.map(n).join(' to ')} mm, but the request says z = ${p.z_mm.map(n).join(' to ')} mm`;
    }
    if (/interfer/i.test(request) && last(rs, 'check_interference') < last(rs, 'add_component')) return 'the request asks about interference, and no check_interference has run on the assembly since its last component';
    return null;
  };
  const res = await runToolLoop(`Build this assembly: ${request}\nParts, lengths in mm: ${JSON.stringify(parts)}`, { ...ctx, verify, route, prompt: ASSEMBLY_PROMPT, tools: ASSEMBLY_TOOLS, agent: 'assembly' });
  const { operations, unresolved, inspection, recorded } = summary(res, executor);
  if (res.status === 'done') {
    const rs = own();
    const placed = rs.filter((r) => r.requestedOperation.type === 'add_component').at(-1);
    const check = rs.filter((r) => r.requestedOperation.type === 'check_interference').at(-1);
    const engine = placed.executionResult?.engine;
    const measurer = engine?.adapter === 'freecad' ? engine.cadVersion : 'the kernel';
    const x = check?.executionResult?.result;
    const interference = x ? ` ${measurer} measures ${n(x.volume_mm3)} mm3 of interference${x.pairs.length > 1 ? `: ${x.pairs.map((p: any) => `${p.a} and ${p.b} ${n(p.volume_mm3)} mm3`).join(', ')}` : ''}.` : '';
    const incomplete = unresolved.length ? ` Incomplete: ${unresolved.length} requested operation${unresolved.length > 1 ? 's' : ''} failed and ${unresolved.length > 1 ? 'were' : 'was'} not redone: ${unresolved.map((u) => `${u.type}: ${u.error}`).join('; ')}.` : '';
    return { kind: 'assembly', report: { operations, unresolved, inspection: placed.validationResult?.inspection ?? inspection,
      text: `${document}: ${recorded} operations recorded; ${measurer} measures an assembly of ${placed.executionResult.result.components} valid solids.${interference}${incomplete}` } };
  }
  return ended(res, operations, unresolved, inspection, recorded);
}
