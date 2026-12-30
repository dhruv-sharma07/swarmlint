import React from "react";

interface ScoreRingProps {
  score: number;
  grade: string;
  gateStatus: "PASS" | "WARN" | "BLOCK";
}

export const ScoreRing: React.FC<ScoreRingProps> = ({ score, grade, gateStatus }) => {
  const accent =
    gateStatus === "PASS"
      ? "text-[#1e5f3e]"
      : gateStatus === "WARN"
        ? "text-[#8a6420]"
        : "text-[#7a2335]";

  const barBg =
    gateStatus === "PASS"
      ? "bg-[#1e5f3e]"
      : gateStatus === "WARN"
        ? "bg-[#8a6420]"
        : "bg-[#7a2335]";

  return (
    <div className="shrink-0 pr-6 border-r border-[#d8d3c6] min-w-[148px]">
      <div className="text-[11px] uppercase tracking-[0.09em] text-[#5c5a52] font-semibold">
        Audit Score
      </div>
      <div className="flex items-baseline gap-1 mt-1">
        <span className={`font-serif-ed text-5xl font-bold leading-none ${accent}`}>
          {score}
        </span>
        <span className="font-mono text-sm text-[#5c5a52]">/100</span>
      </div>
      <div className="h-[3px] w-full bg-[#e6e1d5] mt-3">
        <div
          className={`h-full ${barBg}`}
          style={{ width: `${Math.max(0, Math.min(100, score))}%` }}
        />
      </div>
      <div className="text-[12px] font-mono text-[#5c5a52] mt-2">
        Grade <strong className="text-[#1d2024]">{grade}</strong> · {gateStatus}
      </div>
    </div>
  );
};
