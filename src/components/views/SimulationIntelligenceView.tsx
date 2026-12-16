/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import { Activity } from 'lucide-react';

// L16 T3: only finished FEM jobs, each with everything its numbers rest on. The job type completes a job only when beam theory
// agrees with it (docs/loops/L16_FEM.md), so a failed or running job has no result to show here; the formula and timer that
// used to stand in for a solver are gone.
const pct = (v: number) => `${v >= 0 ? '+' : ''}${v.toFixed(2)} %`;
const mm = (v: number) => `${v.toFixed(6)} mm`;

const Fact: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div className="p-3 bg-graphite-1c border border-graphite-2c rounded-lg">
    <span className="text-neutral-500 block text-[11px]">{label}</span>
    <span className="text-neutral-200">{children}</span>
  </div>
);

const FemResult: React.FC<{ job: any }> = ({ job }) => {
  const r = job.result, a = r.analytic, finest = r.mesh.at(-1);
  return (
    <li data-testid="fem-result" className="p-5 bg-graphite-18 border border-graphite-29 rounded-xl space-y-4 text-xs">
      <div className="flex items-center justify-between">
        <span className="font-semibold text-neutral-100 text-sm">{job.input?.step ?? job.id}</span>
        <span className="text-[11px] text-neutral-500 font-tech">{new Date(job.createdAt).toLocaleString()} · units {r.units.length}, {r.units.force}, {r.units.stress}</span>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 font-tech">
        <Fact label="Material">{r.material.name} · E {r.material.E_MPa} MPa · ν {r.material.nu}</Fact>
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
        <Fact label={`Checked against beam theory (${a.case})`}>
          tip {mm(a.tip_deflection_mm)}, solve {mm(finest.tip_deflection_mm)} ({pct(a.deflection_error_pct)}); stress {a.mid_span_stress_MPa.toFixed(3)} MPa
          ({a.stress_error_pct.map(pct).join(', ')}); the two finest meshes differ by {r.convergence.deflection_change_pct.toFixed(2)} %
          <span className="block text-neutral-500 mt-1">{a.formulas.join(' · ')}</span>
        </Fact>
      </div>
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
  useEffect(() => {
    fetch('/api/jobs', { signal: AbortSignal.timeout(10_000) })
      .then(async (r) => (r.ok ? setJobs(await r.json()) : setError(`the job list answered ${r.status}`)))
      .catch((e) => setError(String(e?.message ?? e)));
  }, []);
  const done = (jobs ?? []).filter((j) => j.type === 'fem' && j.state === 'COMPLETED' && j.result?.analytic?.within === true);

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
          : !done.length ? <p data-testid="simulation-empty" className="text-xs text-neutral-400">No FEM job has finished. A FEM job is submitted to the job list as type fem.</p>
            : <ul className="space-y-4">{done.map((j) => <FemResult key={j.id} job={j} />)}</ul>}
    </div>
  );
};
