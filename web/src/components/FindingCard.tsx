import React, { useState } from "react";
import type { AuditFinding } from "@swarmlint/types";
import { Check, ChevronDown, ChevronRight, Copy, FileText } from "lucide-react";
import { DiffHighlight } from "./DiffHighlight";

const SEV_BORDER: Record<AuditFinding["severity"], string> = {
  critical: "border-l-[#7a2335]",
  high: "border-l-[#8a6420]",
  medium: "border-l-[#3d556e]",
  low: "border-l-[#a5a095]",
};

const SEV_TEXT: Record<AuditFinding["severity"], string> = {
  critical: "text-[#7a2335] bg-[#faf1f3]",
  high: "text-[#8a6420] bg-[#faf5ea]",
  medium: "text-[#2d4a63] bg-[#eff4f8]",
  low: "text-[#5c5a52] bg-[#f0ede5]",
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
    <div
      className={`border-b border-[#d8d3c6] border-l-[3px] bg-white ${SEV_BORDER[finding.severity]}`}
    >
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="w-full px-4 py-3.5 text-left flex items-start gap-3 hover:bg-[#faf9f5] transition-colors"
      >
        <span className="mt-0.5 text-[#5c5a52] shrink-0">
          {open ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
        </span>
        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2 mb-1">
            <span
              className={`text-[10.5px] font-mono font-semibold uppercase tracking-wider px-1.5 py-0.5 ${SEV_TEXT[finding.severity]}`}
            >
              {finding.severity}
            </span>
            <span className="font-mono text-[11px] text-[#5c5a52]">
              {finding.id}
            </span>
            <span className="text-[11px] text-[#5c5a52]">
              · {CAT_LABELS[finding.category]}
            </span>
            <span className="text-[11px] font-mono text-[#5c5a52] ml-auto">
              {(finding.confidence * 100).toFixed(0)}% conf
            </span>
          </div>
          <h3 className="text-[14px] font-semibold text-[#1d2024] leading-snug">
            {finding.title}
          </h3>
          {!open && (
            <p className="text-[12.5px] text-[#5c5a52] mt-0.5 line-clamp-1">
              {finding.summary}
            </p>
          )}
        </div>
      </button>

      {open && (
        <div className="border-t border-[#e7e3d8] px-5 py-4 bg-[#fcfbf8] space-y-4 pl-11">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div>
              <div className="text-[10.5px] uppercase tracking-[0.08em] text-[#5c5a52] font-semibold mb-1">
                Finding Summary
              </div>
              <p className="text-[13.5px] text-[#2b2926] leading-relaxed">
                {finding.summary}
              </p>
            </div>
            <div>
              <div className="text-[10.5px] uppercase tracking-[0.08em] text-[#1e5f3e] font-semibold mb-1">
                Recommended Resolution
              </div>
              <p className="text-[13.5px] text-[#1d2024] leading-relaxed">
                {finding.recommendation}
              </p>
            </div>
          </div>

          {finding.evidence.length > 0 && (
            <div>
              <div className="text-[10.5px] uppercase tracking-[0.08em] text-[#5c5a52] font-semibold mb-2">
                Grounded Blackboard Evidence ({finding.evidence.length})
              </div>
              <div className="border-t border-[#d8d3c6]">
                {finding.evidence.map((ev, idx) => (
                  <div
                    key={idx}
                    className="border-b border-[#e7e3d8] py-2.5 text-[12.5px] text-[#2b2926] leading-relaxed"
                  >
                    <div className="flex flex-wrap items-center gap-3 mb-1 text-[11px] font-mono text-[#5c5a52]">
                      {ev.entryId && (
                        <span className="font-semibold text-[#7a2335]">
                          {ev.entryId}
                        </span>
                      )}
                      {ev.document && (
                        <span className="inline-flex items-center gap-1">
                          <FileText className="w-3 h-3" />
                          {ev.document}
                        </span>
                      )}
                    </div>
                    <DiffHighlight text={ev.snippet} highlight={ev.highlight} />
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#e7e3d8]">
            <div className="text-[11px] font-mono text-[#5c5a52]">
              rule: <span className="text-[#1d2024]">{finding.ruleId}</span>
            </div>
            <button
              type="button"
              onClick={handleCopyPatch}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[12px] font-medium bg-[#1d2024] hover:bg-[#7a2335] text-white transition-colors"
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? "Copied bb_write entry" : "Copy bb_write entry"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
