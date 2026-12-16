/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import { Activity } from 'lucide-react';

// L16 T3: only finished FEM jobs, each with everything its numbers rest on. The job type completes a job only when beam theory
// agrees with it (docs/loops/L16_FEM.md); a running or failed FEM job is named with its state or its reason, never with numbers
// (L16 T4 C12). Beam theory is computed from the same inputs as the solve, so it checks the solve, not the inputs (C4).
const pct = (v: number) => `${v >= 0 ? '+' : ''}${v.toFixed(2)} %`;
const mm = (v: number) => `${v.toFixed(6)} mm`;

const Fact: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div className="p-3 bg-graphite-1c border border-graphite-2c rounded-lg">
    <span className="text-neutral-500 block text-[11px]">{label}</span>
    <span className="text-neutral-200">{children}</span>
  </div>
);

const LIVE = ['CREATED', 'PENDING', 'RUNNING', 'VERIFYING'];
const NOT_CHECKED = 'that the material values belong to the named material, that the load and the supports are the ones the part meets in use, that the inputs were meant in mm, N and MPa, and the part beyond its bounding box (beam theory reads only its length, width and height)';

const FemResult: React.FC<{ job: any }> = ({ job }) => {
  const r = job.result, a = r.analytic, finest = r.mesh.at(-1), p = r.part;
  return (
    <li data-testid="fem-result" className="p-5 bg-graphite-18 border border-graphite-29 rounded-xl space-y-4 text-xs">
      <div className="flex items-center justify-between">
        <span className="font-semibold text-neutral-100 text-sm">{job.input?.step ?? job.id}</span>
        <span className="text-[11px] text-neutral-500 font-tech">{new Date(job.createdAt).toLocaleString()} · units {r.units.length}, {r.units.force}, {r.units.stress}</span>
      </div>
      <Fact label="Part">{p.path} · sha256 {p.sha256.slice(0, 16)}… · volume {p.volume_mm3.toFixed(1)} mm³ · L {a.L_mm} × b {a.b_mm} × h {a.h_mm} mm · I {a.I_mm4.toFixed(1)} mm⁴</Fact>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 font-tech">
        <Fact label="Material">{r.material.name} · E {r.material.E_MPa} MPa · ν {r.material.nu} · yield {r.material.yield_MPa} MPa</Fact>
        <Fact label="Constraints">{r.constraints.map((c: any) => `${c.type} on ${c.side} (${c.faces.join(', ')})`).join('; ')}</Fact>
        <Fact label="Loads">{r.loads.map((l: any) => `${l.N} N along ${l.direction} on ${l.side} (${l.faces.join(', ')})`).join('; ')}</Fact>
      </div>
      <table className="w-full font-tech text-[11px]">
        <thead className="text-neutral-500 text-left">
          <tr><th>Mesh size</th><th>Nodes</th><th>Tetrahedra</th><th>Quality min / mean</th><th>Tip deflection</th><th>Mid-span stress</th></tr>
        </thead>
        <tbody className="text-neutral-200">
          {r.mesh.map((m: any) => (
            <tr key={m.size_mm}>
              <td>{m.size_mm} mm, order {m.order}</td><td>{m.nodes}</td><td>{m.tetra}</td>
              <td>{m.quality.min.toFixed(3)} / {m.quality.mean.toFixed(3)}</td><td>{mm(m.tip_deflection_mm)}</td>
              <td>{m.mid_span_stress_MPa.map((s: any) => `${s.side} ${s.value.toFixed(3)} MPa`).join(', ')}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 font-tech">
        <Fact label="Solved by">{r.solver.name} {r.solver.version} · {r.solver.mesher} · {r.solver.cad}</Fact>
        <Fact label={`Compared with beam theory (${a.case}) on the same inputs`}>
          tip {mm(a.tip_deflection_mm)}, solve {mm(finest.tip_deflection_mm)} ({pct(a.deflection_error_pct)}); stress {a.mid_span_stress_MPa.toFixed(3)} MPa
          ({a.stress_error_pct.map(pct).join(', ')}); the two finest meshes differ by {r.convergence.deflection_change_pct.toFixed(2)} %
          <span className="block text-neutral-500 mt-1">{a.formulas.join(' · ')}</span>
        </Fact>
      </div>
      <Fact label="Against yield">root stress {a.root_stress_MPa.toFixed(1)} MPa by beam theory, yield {r.material.yield_MPa} MPa: safety factor {a.safety_factor.toFixed(2)}</Fact>
      <p data-testid="fem-not-checked" className="text-[11px] text-amber-300/80">Not checked: {NOT_CHECKED}.</p>
      <div>
        <span className="text-neutral-500 block text-[11px] mb-1">Assumptions</span>
        <ul className="list-disc pl-5 text-neutral-300 space-y-0.5">{r.assumptions.map((s: string) => <li key={s}>{s}</li>)}</ul>
      </div>
    </li>
  );
};

export const SimulationIntelligenceView: React.FC = () => {
  const [jobs, setJobs] = useState<any[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fem = (jobs ?? []).filter((j) => j.type === 'fem');
  const live = fem.filter((j) => LIVE.includes(j.state));
  useEffect(() => {
    const read = () => fetch('/api/jobs', { signal: AbortSignal.timeout(10_000) })
      .then(async (r) => (r.ok ? setJobs(await r.json()) : setError(`the job list answered ${r.status}`)))
      .catch((e) => setError(String(e?.message ?? e)));
    if (!jobs) read();
    if (!live.length) return;
    const t = setInterval(read, 5_000); // a live FEM job is read again until it finishes
    return () => clearInterval(t);
  }, [live.length]);
  const done = fem.filter((j) => j.state === 'COMPLETED' && j.result?.analytic?.within === true);
  const failed = fem.filter((j) => j.state === 'FAILED');

  return (
    <div className="flex-1 h-full overflow-y-auto p-6 space-y-6 bg-graphite-0f text-neutral-200">
      <div className="pb-3 border-b border-graphite-23">
        <h1 className="text-xl font-bold tracking-tight text-white flex items-center gap-2">
          <Activity className="w-5 h-5 text-steel-400" />
          <span>Simulation Intelligence</span>
        </h1>
        <p className="text-xs text-neutral-400 mt-1">
          Finished FEM jobs: each solved by CalculiX on a Gmsh mesh in FreeCAD, and finished only where beam theory agrees with it. A result is not an
          engineering sign-off: its material, loads, supports and assumptions below need an engineer's review.
        </p>
      </div>
      {error ? <p className="text-xs text-red-400">The job list could not be read: {error}</p>
        : !jobs ? <p data-testid="simulation-loading" className="text-xs text-neutral-400">Reading the job list…</p>
          : <>
            {live.map((j) => <p key={j.id} data-testid="fem-running" className="text-xs text-neutral-400">{j.input?.step ?? j.id}: {j.state.toLowerCase()}, no result yet</p>)}
            {failed.map((j) => <p key={j.id} data-testid="fem-failed" className="text-xs text-red-400">{j.input?.step ?? j.id}: failed, no result. {j.error ? `${j.error.code}: ${j.error.message}` : ''}</p>)}
            {!done.length ? <p data-testid="simulation-empty" className="text-xs text-neutral-400">No FEM job has finished. A FEM job is submitted to the job list as type fem; only a box cantilever is solved, and there is no screen to submit one yet.</p>
              : <ul className="space-y-4">{done.map((j) => <FemResult key={j.id} job={j} />)}</ul>}
          </>}
    </div>
  );
};
