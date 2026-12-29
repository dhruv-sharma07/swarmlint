import React from "react";

interface ScoreRingProps {
  score: number;
  grade: string;
  gateStatus: "PASS" | "WARN" | "BLOCK";
}

export const ScoreRing: React.FC<ScoreRingProps> = ({ score, grade, gateStatus }) => {
  const radius = 56;
  const stroke = 10;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (Math.max(0, Math.min(100, score)) / 100) * circumference;

  const color =
    gateStatus === "PASS"
      ? "#10b981"
      : gateStatus === "WARN"
        ? "#f59e0b"
        : "#f43f5e";

  return (
    <div className="relative inline-flex items-center justify-center w-36 h-36 shrink-0">
      <svg className="w-36 h-36 -rotate-90" viewBox="0 0 140 140">
        <circle
          cx="70"
          cy="70"
          r={radius}
          fill="none"
          stroke="rgba(148,163,184,0.14)"
          strokeWidth={stroke}
        />
        <circle
          cx="70"
          cy="70"
          r={radius}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          style={{ transition: "stroke-dashoffset 600ms cubic-bezier(0.22, 1, 0.36, 1)" }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-3xl font-bold font-mono tracking-tight text-white">
          {score}
        </span>
        <span className="text-[11px] font-medium uppercase tracking-widest text-slate-400">
          Grade {grade}
        </span>
      </div>
    </div>
  );
};
