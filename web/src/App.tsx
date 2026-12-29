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
  Activity,
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FileCode2,
  FileWarning,
  GitCompareArrows,
  Layers,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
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
      const rep = auditBlackboard(json, meta.id);
      setReport(rep);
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

  const gateBadge =
    report?.gateStatus === "PASS"
      ? { cls: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30", icon: ShieldCheck }
      : report?.gateStatus === "WARN"
        ? { cls: "bg-amber-500/15 text-amber-300 border-amber-500/30", icon: AlertTriangle }
        : { cls: "bg-rose-500/15 text-rose-300 border-rose-500/30", icon: ShieldAlert };

  const GateIcon = gateBadge.icon;

  return (
    <div className="min-h-screen flex flex-col">
      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-[#090D16]/85 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-cyan-400/20 to-emerald-400/10 border border-cyan-400/30 flex items-center justify-center">
              <ShieldCheck className="w-5 h-5 text-cyan-300" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-bold tracking-tight text-white text-base">
                  SwarmLint
                </span>
                <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-cyan-300 border border-slate-700">
                  v{TOOL_VERSION}
                </span>
              </div>
              <p className="text-[11px] text-slate-400 hidden sm:block">
                Verification &amp; Consistency Layer for IRYS Stateful Swarms
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <a
              href="https://github.com/dl1683/irys-stateful-swarms"
              target="_blank"
              rel="noreferrer"
              className="hidden md:inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-slate-200 px-2.5 py-1.5 rounded-lg border border-transparent hover:border-slate-800 transition-colors"
            >
              Built on Stateful Swarms
              <ExternalLink className="w-3 h-3" />
            </a>
            <a
              href="https://github.com/dhruv-sharma07/swarmlint"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-200 hover:text-white px-3 py-1.5 rounded-lg bg-slate-800/80 hover:bg-slate-800 border border-slate-700/80 transition-colors"
            >
              <FileCode2 className="w-3.5 h-3.5 text-cyan-300" />
              GitHub
            </a>
          </div>
        </div>
      </header>

      <main className="max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 flex-1 space-y-6">
        {/* Sample Selector + Upload */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-stretch">
          <div className="lg:col-span-8 grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {SAMPLES.map((s) => {
              const active = selectedSample === s.id;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => loadSample(s)}
                  className={`text-left rounded-xl p-3.5 border transition-all ${
                    active
                      ? "bg-cyan-500/10 border-cyan-400/50 shadow-[0_0_24px_rgba(34,211,238,0.08)]"
                      : "bg-[#0F1624]/80 border-slate-800/80 hover:border-slate-600"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="text-[10px] font-mono uppercase tracking-wider text-cyan-300">
                      {s.scoreLabel}
                    </span>
                    {active && <span className="w-1.5 h-1.5 rounded-full bg-cyan-400" />}
                  </div>
                  <div className="text-xs font-semibold text-slate-100 leading-snug">
                    {s.label}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">{s.subtitle}</div>
                </button>
              );
            })}
          </div>
          <div className="lg:col-span-4 flex">
            <div className="w-full flex flex-col justify-center">
              <UploadDropzone onLoadJson={handleCustomJson} />
            </div>
          </div>
        </section>

        {/* Navigation Tabs */}
        <nav className="flex items-center gap-1 overflow-x-auto border-b border-slate-800/80 pb-px">
          {(
            [
              { key: "overview", label: "Audit Overview", icon: Activity },
              {
                key: "findings",
                label: `Findings (${report?.summaryCounts.total ?? 0})`,
                icon: FileWarning,
              },
              {
                key: "entities",
                label: `Entity Clusters (${report?.entityClusters.length ?? 0})`,
                icon: GitCompareArrows,
              },
              { key: "hygiene", label: "Hygiene & Provenance", icon: Layers },
              { key: "patch", label: "bb_write Patch & Export", icon: Sparkles },
            ] as Array<{ key: TabKey; label: string; icon: React.FC<{ className?: string }> }>
          ).map(({ key, label, icon: Icon }) => {
            const active = activeTab === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setActiveTab(key)}
                className={`inline-flex items-center gap-2 px-4 py-2.5 text-xs font-medium whitespace-nowrap border-b-2 transition-colors ${
                  active
                    ? "border-cyan-400 text-cyan-200"
                    : "border-transparent text-slate-400 hover:text-slate-200"
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {label}
              </button>
            );
          })}
        </nav>

        {/* Error / Loading */}
        {error && (
          <div className="panel p-4 border-rose-500/40 bg-rose-500/10 text-sm text-rose-200">
            Error: {error}
          </div>
        )}
        {loading && (
          <div className="panel p-12 text-center text-sm text-slate-400">
            Running deterministic audit engine on blackboard…
          </div>
        )}

        {/* OVERVIEW TAB */}
        {!loading && report && activeTab === "overview" && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              {/* Readiness Hero Card */}
              <div className="panel lg:col-span-5 p-6 flex flex-col justify-between gap-5">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <span className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
                      Readiness Gate · {report.blackboard.format}
                    </span>
                    <h1 className="text-lg font-bold text-white mt-1 break-all">
                      {report.blackboard.id}
                    </h1>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border shrink-0 ${gateBadge.cls}`}
                  >
                    <GateIcon className="w-3.5 h-3.5" />
                    {report.gateStatus}
                  </span>
                </div>

                <div className="flex items-center gap-6">
                  <ScoreRing
                    score={report.readinessScore}
                    grade={report.grade}
                    gateStatus={report.gateStatus}
                  />
                  <div className="space-y-2 text-xs flex-1">
                    {(
                      [
                        ["Critical", report.summaryCounts.critical, "text-rose-300"],
                        ["High", report.summaryCounts.high, "text-amber-300"],
                        ["Medium", report.summaryCounts.medium, "text-cyan-300"],
                        ["Low", report.summaryCounts.low, "text-slate-300"],
                      ] as const
                    ).map(([label, val, cls]) => (
                      <div key={label} className="flex items-center justify-between">
                        <span className="text-slate-400">{label}</span>
                        <span className={`font-mono font-semibold ${cls}`}>{val}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <p className="text-xs text-slate-400 leading-relaxed line-clamp-3 border-t border-slate-800/80 pt-3">
                  {report.blackboard.task}
                </p>
              </div>

              {/* Category Scores */}
              <div className="panel lg:col-span-7 p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-white">
                    6-Axis Verification Breakdown
                  </h2>
                  <span className="text-[11px] font-mono text-slate-500">
                    0 API calls · deterministic
                  </span>
                </div>
                <div className="space-y-3.5">
                  {report.categoryScores.map((cs) => {
                    const barColor =
                      cs.score >= 85
                        ? "bg-emerald-400"
                        : cs.score >= 65
                          ? "bg-amber-400"
                          : "bg-rose-400";
                    return (
                      <div key={cs.category}>
                        <div className="flex items-center justify-between text-xs mb-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setCatFilter(cs.category);
                              setSevFilter("all");
                              setActiveTab("findings");
                            }}
                            className="font-medium text-slate-200 hover:text-cyan-300 transition-colors"
                          >
                            {cs.label}
                          </button>
                          <div className="flex items-center gap-3 font-mono text-[11px]">
                            <span className="text-slate-500">
                              {cs.findings} finding{cs.findings === 1 ? "" : "s"}
                            </span>
                            <span className="text-slate-200 w-10 text-right">
                              {cs.score}%
                            </span>
                          </div>
                        </div>
                        <div className="h-2 rounded-full bg-slate-800/90 overflow-hidden">
                          <div
                            className={`h-full rounded-full ${barColor}`}
                            style={{
                              width: `${cs.score}%`,
                              transition: "width 500ms cubic-bezier(0.22, 1, 0.36, 1)",
                            }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* KPI Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              {[
                {
                  label: "Active Entries",
                  value: `${report.blackboard.activeEntries}`,
                  sub: `of ${report.blackboard.totalEntries} total`,
                },
                {
                  label: "Open Signals",
                  value: `${report.blackboard.openSignals}`,
                  sub: `${report.blackboard.criticalSignals} critical`,
                },
                {
                  label: "Docs Fully Read",
                  value: `${report.blackboard.fullyReadDocuments}/${report.blackboard.totalDocuments}`,
                  sub: `iter ${report.blackboard.iteration}`,
                },
                {
                  label: "Provenance Rate",
                  value: `${report.blackboard.provenanceRate}%`,
                  sub: "with source.document",
                },
                {
                  label: "Verbatim Quotes",
                  value: `${report.blackboard.evidenceQuoteRate}%`,
                  sub: "with source.evidence",
                },
                {
                  label: "Entity Clusters",
                  value: `${report.entityClusters.length}`,
                  sub: "variant groups",
                },
              ].map((kpi) => (
                <div key={kpi.label} className="panel p-4">
                  <div className="text-[11px] text-slate-400">{kpi.label}</div>
                  <div className="text-2xl font-bold font-mono text-white mt-1">
                    {kpi.value}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">{kpi.sub}</div>
                </div>
              ))}
            </div>

            {/* Priority Findings Preview */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-white">
                  Top Priority Findings
                </h2>
                <button
                  type="button"
                  onClick={() => setActiveTab("findings")}
                  className="text-xs text-cyan-300 hover:text-cyan-200"
                >
                  View all {report.findings.length} →
                </button>
              </div>
              <div className="space-y-2.5">
                {report.findings.slice(0, 5).map((f, idx) => (
                  <FindingCard key={f.id} finding={f} defaultOpen={idx === 1} />
                ))}
              </div>
            </div>
          </div>
        )}

        {/* FINDINGS TAB */}
        {!loading && report && activeTab === "findings" && (
          <div className="space-y-4">
            <div className="panel p-4 flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
              <div className="flex flex-wrap items-center gap-1.5">
                {SEVERITIES.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setSevFilter(s)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-medium capitalize border transition-colors ${
                      sevFilter === s
                        ? "bg-cyan-500/20 text-cyan-200 border-cyan-400/40"
                        : "bg-slate-900/60 text-slate-400 border-slate-800 hover:text-slate-200"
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
                  className="px-3 py-1.5 rounded-lg text-xs bg-[#090D16] border border-slate-700 text-slate-200 outline-none focus:border-cyan-400"
                >
                  {CATEGORIES.map((c) => (
                    <option key={c.key} value={c.key}>
                      {c.label}
                    </option>
                  ))}
                </select>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Filter findings, entry IDs..."
                    className="pl-8 pr-3 py-1.5 w-full sm:w-56 rounded-lg text-xs bg-[#090D16] border border-slate-700 text-slate-200 placeholder-slate-500 outline-none focus:border-cyan-400"
                  />
                </div>
              </div>
            </div>

            {filteredFindings.length === 0 ? (
              <div className="panel p-10 text-center space-y-2">
                <CheckCircle2 className="w-7 h-7 text-emerald-400 mx-auto" />
                <div className="text-sm font-medium text-slate-200">
                  No findings match the active filters.
                </div>
              </div>
            ) : (
              <div className="space-y-2.5">
                {filteredFindings.map((f) => (
                  <FindingCard key={f.id} finding={f} />
                ))}
              </div>
            )}
          </div>
        )}

        {/* ENTITIES TAB */}
        {!loading && report && activeTab === "entities" && (
          <div className="space-y-4">
            <p className="text-xs text-slate-400">
              Surface-form clusters automatically extracted from{" "}
              <code className="text-cyan-300 font-mono">
                structural_profile.key_entities
              </code>{" "}
              and active blackboard entries using legal-suffix normalization, token
              stemming, and edit-distance matching.
            </p>
            {report.entityClusters.length === 0 ? (
              <div className="panel p-10 text-center text-sm text-slate-400">
                No multi-variant entity clusters detected.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {report.entityClusters.map((c, idx) => (
                  <div key={idx} className="panel p-5 space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="text-[10px] font-mono uppercase tracking-wider text-slate-500">
                          Canonical Entity
                        </div>
                        <div className="text-sm font-semibold text-white mt-0.5">
                          {c.canonical}
                        </div>
                      </div>
                      <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-cyan-500/10 text-cyan-300 border border-cyan-500/30">
                        {c.driftType.replace("_", " ")}
                      </span>
                    </div>
                    <div className="space-y-2 pt-1">
                      {c.variants.map((v) => (
                        <div
                          key={v.name}
                          className="rounded-lg bg-[#090D16] border border-slate-800/80 px-3 py-2 text-xs flex items-center justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <div className="font-mono text-slate-200 truncate">
                              {v.name}
                            </div>
                            <div className="text-[10px] text-slate-500 truncate mt-0.5">
                              {v.documents.join(", ") || "no document tag"}
                            </div>
                          </div>
                          <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 shrink-0">
                            ×{v.count}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* HYGIENE TAB */}
        {!loading && report && activeTab === "hygiene" && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div className="panel p-6 space-y-4">
              <h2 className="text-sm font-semibold text-white">
                Active Entry Composition
              </h2>
              <div className="space-y-3">
                {Object.entries(report.blackboard.entryTypes)
                  .sort((a, b) => b[1] - a[1])
                  .map(([type, count]) => {
                    const pct = Math.round(
                      (count / Math.max(1, report.blackboard.activeEntries)) * 100
                    );
                    return (
                      <div key={type}>
                        <div className="flex justify-between text-xs mb-1">
                          <span className="capitalize text-slate-300">{type}</span>
                          <span className="font-mono text-slate-400">
                            {count} ({pct}%)
                          </span>
                        </div>
                        <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
                          <div
                            className="h-full bg-cyan-400 rounded-full"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
              </div>
            </div>

            <div className="panel p-6 space-y-4">
              <h2 className="text-sm font-semibold text-white">
                Signal Lifecycle Breakdown
              </h2>
              <div className="grid grid-cols-2 gap-3">
                {[
                  {
                    label: "Addressed",
                    val: report.blackboard.addressedSignals,
                    cls: "text-emerald-300 border-emerald-500/20 bg-emerald-500/10",
                  },
                  {
                    label: "Open",
                    val: report.blackboard.openSignals,
                    cls: "text-amber-300 border-amber-500/20 bg-amber-500/10",
                  },
                  {
                    label: "Critical Open",
                    val: report.blackboard.criticalSignals,
                    cls: "text-rose-300 border-rose-500/20 bg-rose-500/10",
                  },
                  {
                    label: "Expired",
                    val: report.blackboard.expiredSignals,
                    cls: "text-slate-300 border-slate-700 bg-slate-800/60",
                  },
                ].map((item) => (
                  <div key={item.label} className={`rounded-xl border p-4 ${item.cls}`}>
                    <div className="text-[11px] opacity-80">{item.label}</div>
                    <div className="text-2xl font-bold font-mono mt-1">{item.val}</div>
                  </div>
                ))}
              </div>
              <div className="pt-2 border-t border-slate-800 text-xs text-slate-400 space-y-1">
                <div>
                  CLI gate command:{" "}
                  <code className="font-mono text-cyan-300">
                    swarmlint audit blackboard.json --fail-on critical
                  </code>
                </div>
                {typeof report.blackboard.tokensUsed === "number" && (
                  <div>
                    Tokens recorded in swarm run:{" "}
                    <span className="font-mono text-slate-200">
                      {report.blackboard.tokensUsed.toLocaleString("en-US")}
                    </span>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* PATCH & EXPORT TAB */}
        {!loading && report && activeTab === "patch" && (
          <div className="panel overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-1.5">
                {(
                  [
                    ["patch", "bb_write Patch JSON"],
                    ["markdown", "Audit Report (.md)"],
                    ["prompt", "Verification Pass Prompt"],
                  ] as const
                ).map(([k, label]) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setPatchView(k)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                      patchView === k
                        ? "bg-cyan-500/20 text-cyan-200 border-cyan-400/40"
                        : "bg-slate-900/60 text-slate-400 border-slate-800 hover:text-slate-200"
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
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition-colors"
                >
                  {copiedPatch ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedPatch ? "Copied" : "Copy"}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    downloadFile(
                      patchOutput.filename,
                      patchOutput.content,
                      patchOutput.mime
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-cyan-500 hover:bg-cyan-400 text-slate-950 transition-colors"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download
                </button>
              </div>
            </div>
            <pre className="p-5 text-xs font-mono text-slate-300 overflow-auto max-h-[560px] bg-[#070B12] leading-relaxed">
              {patchOutput.content}
            </pre>
          </div>
        )}
      </main>

      <footer className="border-t border-slate-800/70 py-5 px-6 text-center text-[11px] text-slate-500">
        SwarmLint · MIT License · Built on{" "}
        <a
          href="https://github.com/dl1683/irys-stateful-swarms"
          target="_blank"
          rel="noreferrer"
          className="text-slate-400 hover:text-cyan-300 underline decoration-slate-700"
        >
          dl1683/irys-stateful-swarms
        </a>{" "}
        &amp;{" "}
        <code className="font-mono text-slate-400">@iqidis/blackboard-mcp</code> ·
        Runs 100% locally in your browser.
      </footer>
    </div>
  );
}
