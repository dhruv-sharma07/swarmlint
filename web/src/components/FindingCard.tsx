import React, { useState } from "react";
import type { AuditFinding } from "@swarmlint/types";
import { Check, ChevronDown, ChevronRight, Copy, FileText } from "lucide-react";
import { DiffHighlight } from "./DiffHighlight";

const SEV_STYLES: Record<AuditFinding["severity"], string> = {
  critical: "bg-rose-500/15 text-rose-300 border-rose-500/30",
  high: "bg-amber-500/15 text-amber-300 border-amber-500/30",
  medium: "bg-cyan-500/15 text-cyan-300 border-cyan-500/30",
  low: "bg-slate-500/15 text-slate-300 border-slate-500/30",
};

const CAT_LABELS: Record<AuditFinding["category"], string> = {
  entity_drift: "Entity Drift",
  numeric_conflict: "Numeric Conflict",
  threshold_proximity: "Threshold Proximity",
  citation_gap: "Citation Gap",
  attribute_gap: "Synthesis / Scope",
  hygiene: "Signal & Provenance",
};

interface FindingCardProps {
  finding: AuditFinding;
  defaultOpen?: boolean;
}

export const FindingCard: React.FC<FindingCardProps> = ({
  finding,
  defaultOpen = false,
}) => {
  const [open, setOpen] = useState(defaultOpen);
  const [copied, setCopied] = useState(false);

  const handleCopyPatch = (e: React.MouseEvent) => {
    e.stopPropagation();
    navigator.clipboard.writeText(JSON.stringify(finding.patchEntry, null, 2));
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="panel overflow-hidden transition-colors hover:border-slate-600/60">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="w-full px-5 py-4 text-left flex items-start gap-3"
      >
        <span className="mt-0.5 text-slate-500 shrink-0">
          {open ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
        </span>
        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2 mb-1.5">
            <span
              className={`text-[11px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded border ${SEV_STYLES[finding.severity]}`}
            >
              {finding.severity}
            </span>
            <span className="font-mono text-[11px] text-slate-400">
              {finding.id}
            </span>
            <span className="text-[11px] px-2 py-0.5 rounded bg-slate-800/80 text-slate-300 border border-slate-700/60">
              {CAT_LABELS[finding.category]}
            </span>
            <span className="text-[11px] font-mono text-slate-500 ml-auto">
              {(finding.confidence * 100).toFixed(0)}% conf
            </span>
          </div>
          <h3 className="text-sm font-semibold text-slate-100 leading-snug">
            {finding.title}
          </h3>
          {!open && (
            <p className="text-xs text-slate-400 mt-1 line-clamp-1">
              {finding.summary}
            </p>
          )}
        </div>
      </button>

      {open && (
        <div className="border-t border-slate-800/80 px-5 py-4 bg-[#0B111E]/70 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <div className="text-[11px] uppercase tracking-wider text-slate-500 font-semibold mb-1">
                Finding Summary
              </div>
              <p className="text-sm text-slate-300 leading-relaxed">
                {finding.summary}
              </p>
            </div>
            <div>
              <div className="text-[11px] uppercase tracking-wider text-emerald-400/90 font-semibold mb-1">
                Recommended Resolution
              </div>
              <p className="text-sm text-slate-200 leading-relaxed">
                {finding.recommendation}
              </p>
            </div>
          </div>

          {finding.evidence.length > 0 && (
            <div>
              <div className="text-[11px] uppercase tracking-wider text-slate-500 font-semibold mb-2">
                Grounded Blackboard Evidence ({finding.evidence.length})
              </div>
              <div className="space-y-2">
                {finding.evidence.map((ev, idx) => (
                  <div
                    key={idx}
                    className="rounded-lg border border-slate-800 bg-[#090D16] p-3 text-xs font-mono text-slate-300 leading-relaxed"
                  >
                    <div className="flex flex-wrap items-center gap-2 mb-1.5 text-[11px] text-slate-400">
                      {ev.entryId && (
                        <span className="px-1.5 py-0.5 rounded bg-cyan-500/10 text-cyan-300 border border-cyan-500/20">
                          {ev.entryId}
                        </span>
                      )}
                      {ev.document && (
                        <span className="inline-flex items-center gap-1 text-slate-400">
                          <FileText className="w-3 h-3" />
                          {ev.document}
                        </span>
                      )}
                    </div>
                    <div className="font-sans text-xs text-slate-300">
                      <DiffHighlight text={ev.snippet} highlight={ev.highlight} />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-800/70">
            <div className="text-[11px] font-mono text-slate-500">
              rule: <span className="text-slate-300">{finding.ruleId}</span>
            </div>
            <button
              type="button"
              onClick={handleCopyPatch}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-200 border border-cyan-400/30 transition-colors"
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? "Copied bb_write entry!" : "Copy bb_write Entry"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
