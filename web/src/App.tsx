import React, { useEffect, useMemo, useState } from "react";
import {
  auditBlackboard,
  formatMarkdownReport,
  generateBbPatch,
  generateVerificationPrompt,
  TOOL_VERSION,
} from "@swarmlint/index";
import type { AuditReport, FindingCategory, Severity } from "@swarmlint/types";
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Search,
} from "lucide-react";
import { ScoreRing } from "./components/ScoreRing";
import { FindingCard } from "./components/FindingCard";
import { UploadDropzone } from "./components/UploadDropzone";

type TabKey = "overview" | "findings" | "entities" | "hygiene" | "patch";
type PatchView = "patch" | "markdown" | "prompt";

interface SampleMeta {
  id: string;
  label: string;
  subtitle: string;
  scoreLabel: string;
  url: string;
}

const SAMPLES: SampleMeta[] = [
  {
    id: "entity_details_bb",
    label: "Sanctions Entity Extraction",
    subtitle: "520 entries · 7 docs",
    scoreLabel: "Harvey LAB 80/85",
    url: "./samples/entity_details_bb.json",
  },
  {
    id: "lien_and_debt_bb",
    label: "UCC Lien & Debt Extraction",
    subtitle: "538 entries · 12 docs",
    scoreLabel: "Harvey LAB 54/59",
    url: "./samples/lien_and_debt_bb.json",
  },
  {
    id: "credit_agreement_bb",
    label: "Credit Agreement Comparison",
    subtitle: "2,400 entries · 5 docs",
    scoreLabel: "Harvey LAB 40/40",
    url: "./samples/credit_agreement_bb.json",
  },
];

const SEVERITIES: Array<Severity | "all"> = ["all", "critical", "high", "medium", "low"];

const CATEGORIES: Array<{ key: FindingCategory | "all"; label: string }> = [
  { key: "all", label: "All Categories" },
  { key: "threshold_proximity", label: "Thresholds" },
  { key: "entity_drift", label: "Entity Drift" },
  { key: "numeric_conflict", label: "Numeric Integrity" },
  { key: "citation_gap", label: "Citations" },
  { key: "attribute_gap", label: "Synthesis & Scope" },
  { key: "hygiene", label: "Hygiene" },
];

function downloadFile(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export default function App() {
  const [selectedSample, setSelectedSample] = useState<string>(SAMPLES[0].id);
  const [report, setReport] = useState<AuditReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<TabKey>("overview");
  const [sevFilter, setSevFilter] = useState<Severity | "all">("all");
  const [catFilter, setCatFilter] = useState<FindingCategory | "all">("all");
  const [query, setQuery] = useState("");
  const [patchView, setPatchView] = useState<PatchView>("patch");
  const [copiedPatch, setCopiedPatch] = useState(false);

  const loadSample = async (meta: SampleMeta) => {
    setLoading(true);
    setError(null);
    setSelectedSample(meta.id);
    try {
      const res = await fetch(meta.url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      setReport(auditBlackboard(json, meta.id));
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load benchmark sample."
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSample(SAMPLES[0]);
  }, []);

  const handleCustomJson = (raw: unknown, fileName: string) => {
    try {
      const rep = auditBlackboard(raw, fileName);
      setSelectedSample("custom");
      setError(null);
      setReport(rep);
      setActiveTab("overview");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Invalid blackboard schema.");
    }
  };

  const filteredFindings = useMemo(() => {
    if (!report) return [];
    const q = query.trim().toLowerCase();
    return report.findings.filter((f) => {
      if (sevFilter !== "all" && f.severity !== sevFilter) return false;
      if (catFilter !== "all" && f.category !== catFilter) return false;
      if (!q) return true;
      return (
        f.title.toLowerCase().includes(q) ||
        f.summary.toLowerCase().includes(q) ||
        f.ruleId.toLowerCase().includes(q) ||
        f.id.toLowerCase().includes(q) ||
        f.entryIds.some((id) => id.toLowerCase().includes(q))
      );
    });
  }, [report, sevFilter, catFilter, query]);

  const patchOutput = useMemo(() => {
    if (!report) return { content: "", filename: "", mime: "text/plain" };
    if (patchView === "patch") {
      return {
        content: JSON.stringify(generateBbPatch(report), null, 2),
        filename: `${report.blackboard.id}-bb-patch.json`,
        mime: "application/json",
      };
    }
    if (patchView === "markdown") {
      return {
        content: formatMarkdownReport(report),
        filename: `${report.blackboard.id}-audit-report.md`,
        mime: "text/markdown",
      };
    }
    return {
      content: generateVerificationPrompt(report),
      filename: `${report.blackboard.id}-verification-prompt.md`,
      mime: "text/markdown",
    };
  }, [report, patchView]);

  const handleCopyAll = () => {
    navigator.clipboard.writeText(patchOutput.content);
    setCopiedPatch(true);
    setTimeout(() => setCopiedPatch(false), 1800);
  };

  const gateCls =
    report?.gateStatus === "PASS"
      ? "text-[#1e5f3e] bg-[#eef6f1] border-[#1e5f3e]/40"
      : report?.gateStatus === "WARN"
        ? "text-[#8a6420] bg-[#faf5ea] border-[#8a6420]/40"
        : "text-[#7a2335] bg-[#faf1f3] border-[#7a2335]/40";

  return (
    <div className="min-h-screen flex flex-col">
      {/* Editorial Docket Header */}
      <header className="bg-white border-b border-[#d8d3c6]">
        <div className="max-w-6xl mx-auto px-5 py-4 flex items-end justify-between gap-4 flex-wrap double-bottom">
          <div>
            <div className="text-[11px] font-mono uppercase tracking-[0.12em] text-[#7a2335] font-semibold">
              IRYS Stateful Swarms · Verification Sheet v{TOOL_VERSION}
            </div>
            <h1 className="font-serif-ed text-3xl font-bold tracking-tight text-[#1d2024] leading-tight">
              SwarmLint
            </h1>
          </div>
          <div className="flex items-center gap-4 text-[12.5px] text-[#5c5a52]">
            <a
              href="https://github.com/dl1683/irys-stateful-swarms"
              target="_blank"
              rel="noreferrer"
              className="hidden sm:inline-flex items-center gap-1 hover:text-[#7a2335]"
            >
              Stateful Swarms Spec <ExternalLink className="w-3 h-3" />
            </a>
            <a
              href="https://github.com/dhruv-sharma07/swarmlint"
              target="_blank"
              rel="noreferrer"
              className="font-semibold text-[#1d2024] underline decoration-[#d8d3c6] underline-offset-4 hover:decoration-[#7a2335]"
            >
              GitHub Repository
            </a>
          </div>
        </div>

        {/* Sample Switcher Strip + File Loader */}
        <div className="max-w-6xl mx-auto px-5 py-3 flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Benchmark blackboards">
            {SAMPLES.map((s) => {
              const active = selectedSample === s.id;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => loadSample(s)}
                  className={`text-left px-3 py-1.5 text-[12px] border transition-colors ${
                    active
                      ? "bg-[#1d2024] text-white border-[#1d2024]"
                      : "bg-[#f7f5ef] text-[#2b2926] border-[#d8d3c6] hover:border-[#2b2926]"
                  }`}
                >
                  <span className="font-semibold">{s.label}</span>
                  <span
                    className={`ml-2 font-mono text-[10.5px] ${
                      active ? "text-[#d8d3c6]" : "text-[#5c5a52]"
                    }`}
                  >
                    {s.scoreLabel}
                  </span>
                </button>
              );
            })}
          </div>
          <div className="lg:w-72">
            <UploadDropzone onLoadJson={handleCustomJson} />
          </div>
        </div>
      </header>

      <main className="max-w-6xl w-full mx-auto px-5 py-6 flex-1 space-y-6">
        {/* Flat Underline Tabs */}
        <nav className="flex items-center gap-6 overflow-x-auto border-b border-[#d8d3c6]">
          {(
            [
              { key: "overview", label: "Overview" },
              { key: "findings", label: `Findings (${report?.summaryCounts.total ?? 0})` },
              { key: "entities", label: `Entity Clusters (${report?.entityClusters.length ?? 0})` },
              { key: "hygiene", label: "Hygiene & Provenance" },
              { key: "patch", label: "bb_write Patch" },
            ] as Array<{ key: TabKey; label: string }>
          ).map(({ key, label }) => {
            const active = activeTab === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setActiveTab(key)}
                className={`pb-2.5 text-[13px] whitespace-nowrap border-b-2 transition-colors ${
                  active
                    ? "border-[#7a2335] text-[#1d2024] font-semibold"
                    : "border-transparent text-[#5c5a52] hover:text-[#1d2024]"
                }`}
              >
                {label}
              </button>
            );
          })}
        </nav>

        {error && (
          <div className="border-l-4 border-[#7a2335] bg-[#faf1f3] px-4 py-3 text-[13px] text-[#7a2335]">
            Error: {error}
          </div>
        )}
        {loading && (
          <div className="sheet p-12 text-center text-[13px] text-[#5c5a52] font-mono">
            Running deterministic audit engine on blackboard…
          </div>
        )}

        {/* OVERVIEW */}
        {!loading && report && activeTab === "overview" && (
          <div className="space-y-8">
            <section className="sheet p-6">
              <div className="flex flex-col md:flex-row gap-6 items-start">
                <ScoreRing
                  score={report.readinessScore}
                  grade={report.grade}
                  gateStatus={report.gateStatus}
                />
                <div className="flex-1 min-w-0 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-[11px] font-mono uppercase text-[#5c5a52]">
                        {report.blackboard.format} · iter {report.blackboard.iteration}
                      </div>
                      <h2 className="font-serif-ed text-2xl font-bold text-[#1d2024] break-all">
                        {report.blackboard.id}
                      </h2>
                    </div>
                    <span className={`font-mono text-[11.5px] font-semibold px-2.5 py-1 border ${gateCls}`}>
                      GATE: {report.gateStatus}
                    </span>
                  </div>
                  <p className="text-[13.5px] text-[#5c5a52] leading-relaxed max-w-3xl">
                    {report.blackboard.task}
                  </p>
                  <div className="flex flex-wrap gap-x-6 gap-y-1 pt-2 border-t border-[#e7e3d8] text-[12px] font-mono">
                    <span>Critical: <strong className="text-[#7a2335]">{report.summaryCounts.critical}</strong></span>
                    <span>High: <strong className="text-[#8a6420]">{report.summaryCounts.high}</strong></span>
                    <span>Medium: <strong>{report.summaryCounts.medium}</strong></span>
                    <span>Low: <strong>{report.summaryCounts.low}</strong></span>
                    <span className="text-[#5c5a52]">· Active: {report.blackboard.activeEntries}/{report.blackboard.totalEntries}</span>
                    <span className="text-[#5c5a52]">· Docs read: {report.blackboard.fullyReadDocuments}/{report.blackboard.totalDocuments}</span>
                    <span className="text-[#5c5a52]">· Quotes: {report.blackboard.evidenceQuoteRate}%</span>
                  </div>
                </div>
              </div>
            </section>

            {/* 6-Axis Hairline Ledger Table */}
            <section>
              <h2 className="font-serif-ed text-xl font-bold text-[#1d2024] mb-3">
                Six-Axis Verification Breakdown
              </h2>
              <div className="rule-top bg-white border-x border-b border-[#d8d3c6] overflow-x-auto">
                <table className="w-full text-left text-[13.5px] border-collapse">
                  <thead>
                    <tr className="border-b border-[#2b2926] text-[11px] uppercase tracking-[0.07em] text-[#5c5a52]">
                      <th className="py-2.5 px-4 font-semibold">Axis</th>
                      <th className="py-2.5 px-4 font-semibold">Status Meter</th>
                      <th className="py-2.5 px-4 font-semibold text-right">Findings</th>
                      <th className="py-2.5 px-4 font-semibold text-right">Score</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.categoryScores.map((cs) => {
                      const bar =
                        cs.score >= 85
                          ? "bg-[#1e5f3e]"
                          : cs.score >= 65
                            ? "bg-[#8a6420]"
                            : "bg-[#7a2335]";
                      return (
                        <tr key={cs.category} className="border-b border-[#e7e3d8] last:border-b-0">
                          <td className="py-3 px-4 font-medium">
                            <button
                              type="button"
                              onClick={() => {
                                setCatFilter(cs.category);
                                setSevFilter("all");
                                setActiveTab("findings");
                              }}
                              className="hover:text-[#7a2335] hover:underline text-left"
                            >
                              {cs.label}
                            </button>
                          </td>
                          <td className="py-3 px-4 w-56">
                            <div className="h-[5px] bg-[#ece8de]">
                              <div className={`h-full ${bar}`} style={{ width: `${cs.score}%` }} />
                            </div>
                          </td>
                          <td className="py-3 px-4 text-right font-mono text-[#5c5a52]">{cs.findings}</td>
                          <td className="py-3 px-4 text-right font-mono font-semibold">{cs.score}%</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Top Priority Findings */}
            <section>
              <div className="flex items-baseline justify-between mb-3">
                <h2 className="font-serif-ed text-xl font-bold text-[#1d2024]">
                  Priority Findings
                </h2>
                <button
                  type="button"
                  onClick={() => setActiveTab("findings")}
                  className="text-[12.5px] font-semibold text-[#7a2335] hover:underline"
                >
                  Open full ledger ({report.findings.length}) →
                </button>
              </div>
              <div className="rule-top border-x border-[#d8d3c6]">
                {report.findings.slice(0, 5).map((f, idx) => (
                  <FindingCard key={f.id} finding={f} defaultOpen={idx === 1} />
                ))}
              </div>
            </section>
          </div>
        )}

        {/* FINDINGS */}
        {!loading && report && activeTab === "findings" && (
          <div className="space-y-4">
            <div className="flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between border-b border-[#d8d3c6] pb-3">
              <div className="flex flex-wrap items-center gap-1.5">
                {SEVERITIES.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setSevFilter(s)}
                    className={`px-2.5 py-1 text-[12px] font-mono capitalize border transition-colors ${
                      sevFilter === s
                        ? "bg-[#7a2335] text-white border-[#7a2335]"
                        : "bg-white text-[#2b2926] border-[#d8d3c6] hover:border-[#2b2926]"
                    }`}
                  >
                    {s}
                  </button>
                ))}
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                <select
                  value={catFilter}
                  onChange={(e) => setCatFilter(e.target.value as FindingCategory | "all")}
                  className="px-3 py-1.5 text-[12.5px] bg-white border border-[#a8a293] text-[#1d2024]"
                >
                  {CATEGORIES.map((c) => (
                    <option key={c.key} value={c.key}>
                      {c.label}
                    </option>
                  ))}
                </select>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[#5c5a52] absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Filter findings, entry IDs…"
                    className="pl-8 pr-3 py-1.5 w-full sm:w-56 text-[12.5px] bg-white border border-[#a8a293] text-[#1d2024] placeholder-[#827f76]"
                  />
                </div>
              </div>
            </div>

            {filteredFindings.length === 0 ? (
              <div className="sheet p-10 text-center space-y-2">
                <CheckCircle2 className="w-6 h-6 text-[#1e5f3e] mx-auto" />
                <div className="text-[13.5px] font-medium text-[#1d2024]">
                  No findings match the active filters.
                </div>
              </div>
            ) : (
              <div className="rule-top border-x border-[#d8d3c6]">
                {filteredFindings.map((f) => (
                  <FindingCard key={f.id} finding={f} />
                ))}
              </div>
            )}
          </div>
        )}

        {/* ENTITIES */}
        {!loading && report && activeTab === "entities" && (
          <div className="space-y-4">
            <p className="text-[13px] text-[#5c5a52]">
              Surface-form clusters extracted from <code className="text-[#7a2335]">structural_profile.key_entities</code> and active blackboard entries using legal-suffix normalization and edit distance.
            </p>
            {report.entityClusters.length === 0 ? (
              <div className="sheet p-10 text-center text-[13px] text-[#5c5a52]">
                No multi-variant entity clusters detected.
              </div>
            ) : (
              <div className="rule-top bg-white border-x border-b border-[#d8d3c6] overflow-x-auto">
                <table className="w-full text-left text-[13px] border-collapse">
                  <thead>
                    <tr className="border-b border-[#2b2926] text-[11px] uppercase tracking-[0.07em] text-[#5c5a52]">
                      <th className="py-2.5 px-4 font-semibold">Canonical Entity</th>
                      <th className="py-2.5 px-4 font-semibold">Drift Type</th>
                      <th className="py-2.5 px-4 font-semibold">Observed Surface Variants</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.entityClusters.map((c, idx) => (
                      <tr key={idx} className="border-b border-[#e7e3d8] align-top">
                        <td className="py-3.5 px-4 font-semibold text-[#1d2024]">{c.canonical}</td>
                        <td className="py-3.5 px-4 font-mono text-[11px] uppercase text-[#7a2335] whitespace-nowrap">
                          {c.driftType.replace("_", " ")}
                        </td>
                        <td className="py-3.5 px-4 space-y-1">
                          {c.variants.map((v) => (
                            <div key={v.name} className="flex items-baseline justify-between gap-4 border-b border-dotted border-[#d8d3c6] last:border-b-0 pb-1 last:pb-0">
                              <span className="font-mono text-[#1d2024]">{v.name}</span>
                              <span className="text-[11px] font-mono text-[#5c5a52] shrink-0">
                                ×{v.count} {v.documents.length ? `· ${v.documents.join(", ")}` : ""}
                              </span>
                            </div>
                          ))}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* HYGIENE */}
        {!loading && report && activeTab === "hygiene" && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="sheet p-6 space-y-4">
              <h2 className="font-serif-ed text-xl font-bold text-[#1d2024]">
                Active Entry Composition
              </h2>
              <div className="space-y-3 border-t border-[#e7e3d8] pt-3">
                {Object.entries(report.blackboard.entryTypes)
                  .sort((a, b) => b[1] - a[1])
                  .map(([type, count]) => {
                    const pct = Math.round(
                      (count / Math.max(1, report.blackboard.activeEntries)) * 100
                    );
                    return (
                      <div key={type}>
                        <div className="flex justify-between text-[12.5px] mb-1">
                          <span className="capitalize font-medium">{type}</span>
                          <span className="font-mono text-[#5c5a52]">{count} ({pct}%)</span>
                        </div>
                        <div className="h-[5px] bg-[#ece8de]">
                          <div className="h-full bg-[#2b2926]" style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    );
                  })}
              </div>
            </div>

            <div className="sheet p-6 space-y-4">
              <h2 className="font-serif-ed text-xl font-bold text-[#1d2024]">
                Signal Lifecycle Ledger
              </h2>
              <dl className="divide-y divide-[#e7e3d8] border-y border-[#e7e3d8] text-[13.5px]">
                {[
                  ["Addressed signals", report.blackboard.addressedSignals, "text-[#1e5f3e]"],
                  ["Open signals", report.blackboard.openSignals, "text-[#8a6420]"],
                  ["Critical open signals", report.blackboard.criticalSignals, "text-[#7a2335]"],
                  ["Expired signals", report.blackboard.expiredSignals, "text-[#5c5a52]"],
                ].map(([lbl, val, cls]) => (
                  <div key={String(lbl)} className="flex justify-between py-2.5">
                    <dt className="text-[#5c5a52]">{lbl}</dt>
                    <dd className={`font-mono font-semibold ${cls}`}>{val}</dd>
                  </div>
                ))}
              </dl>
              <div className="text-[12px] text-[#5c5a52] space-y-1">
                <div>CLI gate: <code className="text-[#1d2024]">swarmlint audit blackboard.json --fail-on critical</code></div>
                {typeof report.blackboard.tokensUsed === "number" && (
                  <div>Tokens recorded: <strong className="font-mono text-[#1d2024]">{report.blackboard.tokensUsed.toLocaleString("en-US")}</strong></div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* PATCH & EXPORT */}
        {!loading && report && activeTab === "patch" && (
          <div className="sheet overflow-hidden">
            <div className="px-5 py-3 border-b border-[#d8d3c6] bg-[#faf9f5] flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-1.5">
                {(
                  [
                    ["patch", "bb_write Patch JSON"],
                    ["markdown", "Audit Report (.md)"],
                    ["prompt", "Verification Prompt"],
                  ] as const
                ).map(([k, label]) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setPatchView(k)}
                    className={`px-3 py-1 text-[12px] font-medium border transition-colors ${
                      patchView === k
                        ? "bg-[#1d2024] text-white border-[#1d2024]"
                        : "bg-white text-[#2b2926] border-[#d8d3c6]"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopyAll}
                  className="inline-flex items-center gap-1.5 px-3 py-1 text-[12px] font-medium border border-[#2b2926] bg-white hover:bg-[#f0ede5]"
                >
                  {copiedPatch ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedPatch ? "Copied" : "Copy"}
                </button>
                <button
                  type="button"
                  onClick={() => downloadFile(patchOutput.filename, patchOutput.content, patchOutput.mime)}
                  className="inline-flex items-center gap-1.5 px-3 py-1 text-[12px] font-medium bg-[#7a2335] hover:bg-[#5e1a28] text-white"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download
                </button>
              </div>
            </div>
            <pre className="p-5 text-[12px] font-mono text-[#1d2024] overflow-auto max-h-[560px] bg-white leading-relaxed">
              {patchOutput.content}
            </pre>
          </div>
        )}
      </main>

      <footer className="border-t border-[#d8d3c6] py-5 px-5 text-center text-[11.5px] text-[#5c5a52]">
        SwarmLint · MIT License · Built on{" "}
        <a
          href="https://github.com/dl1683/irys-stateful-swarms"
          target="_blank"
          rel="noreferrer"
          className="underline hover:text-[#7a2335]"
        >
          dl1683/irys-stateful-swarms
        </a>{" "}
        &amp; <code>@iqidis/blackboard-mcp</code> · Runs deterministically in-browser.
      </footer>
    </div>
  );
}
