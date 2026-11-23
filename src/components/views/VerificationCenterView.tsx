/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import {
  ShieldCheck,
  CheckCircle2,
  AlertTriangle,
  Download,
  FileCheck,
  Cpu,
  Layers,
  Ruler,
  RefreshCw,
} from 'lucide-react';
import { VerificationCheckItem, CADModelParameters } from '../../types/cad';
import { INITIAL_VERIFICATION_CHECKS } from '../../data/mockCadData';

interface VerificationCenterViewProps {
  parameters: CADModelParameters;
  onOpenReportModal: () => void;
}

export const VerificationCenterView: React.FC<VerificationCenterViewProps> = ({
  parameters,
  onOpenReportModal,
}) => {
  const [checks, setChecks] = useState<VerificationCheckItem[]>(INITIAL_VERIFICATION_CHECKS);
  const [isAuditing, setIsAuditing] = useState(false);

  const handleRunFreshAudit = () => {
    setIsAuditing(true);
    setTimeout(() => {
      setIsAuditing(false);
    }, 1000);
  };

  return (
    <div className="flex-1 h-full overflow-y-auto p-6 space-y-6 bg-graphite-0f select-none text-neutral-200">
      {/* Header */}
      <div className="flex items-center justify-between pb-3 border-b border-graphite-23">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-white flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-emerald-400" />
            <span>Independent Verification & Geometry Audit Center</span>
            <span className="px-2 py-0.5 rounded text-[10px] font-tech uppercase bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
              Deterministic B-Rep
            </span>
          </h1>
          <p className="text-xs text-neutral-400 mt-1">
            Separation of concerns: The AI CAD agent cannot mark its own work as passed. An independent mathematical kernel audits all operations.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            onClick={handleRunFreshAudit}
            disabled={isAuditing}
            className="flex items-center gap-2 px-3.5 py-1.5 bg-graphite-1d hover:bg-graphite-28 text-neutral-200 rounded-lg text-xs font-medium border border-graphite-33 transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isAuditing ? 'animate-spin motion-reduce:animate-none' : ''}`} />
            <span>Run Fresh Audit</span>
          </button>
          <button
            onClick={onOpenReportModal}
            className="flex items-center gap-2 px-3.5 py-1.5 bg-steel-600 hover:bg-steel-500 text-white rounded-lg text-xs font-semibold shadow-md transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export Certificate</span>
          </button>
        </div>
      </div>

      {/* L10 T8: restored at the human's request; it shows fixed data, so it says so. */}
      <p data-testid="demo-label" role="note" className="p-3 rounded-lg border border-amber-500/30 bg-amber-500/5 text-xs text-amber-200">
        Demo data: the checks below are fixed samples and verify nothing. A kernel part's real inspection is in the workspace's Verification Results tab.
      </p>

      {/* Main Verification Dashboard */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="p-4 bg-graphite-18 border border-graphite-29 rounded-xl space-y-1">
          <div className="text-xs text-neutral-400">Total Verification Rules</div>
          <div className="text-2xl font-bold font-tech text-white">5 Checks</div>
          <div className="text-[11px] text-neutral-500 font-tech">Geometry, Topology, Tolerance, DFM</div>
        </div>
        <div className="p-4 bg-graphite-18 border border-graphite-29 rounded-xl space-y-1">
          <div className="text-xs text-neutral-400">Passed Rules</div>
          <div className="text-2xl font-bold font-tech text-emerald-400">5 / 5 (100%)</div>
          <div className="text-[11px] text-emerald-400 font-tech">Zero non-manifold edges</div>
        </div>
        <div className="p-4 bg-graphite-18 border border-graphite-29 rounded-xl space-y-1">
          <div className="text-xs text-neutral-400">Topology formula (sample)</div>
          <div className="text-2xl font-bold font-tech text-steel-400">V - E + F = 2</div>
          <div className="text-[11px] text-neutral-500 font-tech">Watertight single domain</div>
        </div>
        <div className="p-4 bg-graphite-18 border border-graphite-29 rounded-xl space-y-1">
          <div className="text-xs text-neutral-400">Audit Engine Kernel</div>
          <div className="text-2xl font-bold font-tech text-white">No kernel (sample)</div>
          <div className="text-[11px] text-neutral-500 font-tech">Precision 0.0001 mm</div>
        </div>
      </div>

      {/* Detailed Check Table */}
      <div className="p-5 bg-graphite-18 border border-graphite-29 rounded-xl space-y-4">
        <div className="font-semibold text-neutral-100 text-sm">
          Active Geometric & Tolerance Verification Checks
        </div>

        <div className="space-y-3">
          {checks.map((chk) => (
            <div
              key={chk.id}
              className="p-3.5 bg-graphite-1c border border-graphite-2c rounded-lg text-xs space-y-2"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0" />
                  <span className="font-semibold text-neutral-100">{chk.checkName}</span>
                  <span className="text-[10px] text-neutral-500 font-tech">({chk.category})</span>
                </div>
                <span className="px-2 py-0.5 rounded text-[10px] font-tech font-bold uppercase bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                  {chk.status}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-4 pl-7 text-[11px] font-tech text-neutral-400">
                <div>
                  <span className="text-neutral-500">Expected Criterion: </span>
                  <span className="text-neutral-300">{chk.expected}</span>
                </div>
                <div>
                  <span className="text-neutral-500">Measured Value: </span>
                  <span className="text-neutral-300">{chk.actual}</span>
                </div>
              </div>

              <div className="pl-7 pt-1 border-t border-graphite-23 flex items-center justify-between text-[11px] font-tech">
                <span className="text-steel-400">Deterministic Evidence: {chk.evidence}</span>
                <span className="text-neutral-500">{chk.system}</span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
