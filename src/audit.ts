import { normalizeBlackboard } from "./normalize.js";
import { detectAttributeGaps } from "./rules/attributeGap.js";
import { detectCitationGaps } from "./rules/citationGap.js";
import { detectEntityDrift } from "./rules/entityDrift.js";
import { detectHygieneIssues } from "./rules/hygiene.js";
import { detectNumericConflicts } from "./rules/numericDrift.js";
import { detectThresholdProximity } from "./rules/thresholdProximity.js";
import type {
  AuditFinding,
  AuditReport,
  BbPatchFile,
  CategoryScore,
  FindingCategory,
  Severity,
  SnapshotDiff,
} from "./types.js";

export const TOOL_VERSION = "1.0.0";

const CATEGORY_META: Record<FindingCategory, { label: string; weight: number }> = {
  entity_drift: { label: "Entity Consistency", weight: 0.2 },
  numeric_conflict: { label: "Numeric Integrity", weight: 0.18 },
  threshold_proximity: { label: "Threshold Checks", weight: 0.17 },
  citation_gap: { label: "Citation Anchors", weight: 0.15 },
  attribute_gap: { label: "Synthesis & Scope", weight: 0.15 },
  hygiene: { label: "Signal & Provenance", weight: 0.15 },
};

const SEV_PENALTY: Record<Severity, number> = {
  critical: 35,
  high: 22,
  medium: 11,
  low: 5,
};

const SEV_ORDER: Record<Severity, number> = {
  critical: 0,
  high: 1,
  medium: 2,
  low: 3,
};

function computeGrade(score: number): AuditReport["grade"] {
  if (score >= 90) return "A";
  if (score >= 78) return "B";
  if (score >= 65) return "C";
  if (score >= 50) return "D";
  return "F";
}

export function auditBlackboard(raw: unknown, fallbackId = "blackboard"): AuditReport {
  const bb = normalizeBlackboard(raw, fallbackId);

  const entityRes = detectEntityDrift(bb);
  const numericFindings = detectNumericConflicts(bb);
  const thresholdFindings = detectThresholdProximity(bb);
  const citationFindings = detectCitationGaps(bb);
  const attributeFindings = detectAttributeGaps(bb);
  const hygieneFindings = detectHygieneIssues(bb);

  const findings: AuditFinding[] = [
    ...thresholdFindings,
    ...entityRes.findings,
    ...numericFindings,
    ...citationFindings,
    ...attributeFindings,
    ...hygieneFindings,
  ].sort((a, b) => {
    const sevDiff = SEV_ORDER[a.severity] - SEV_ORDER[b.severity];
    if (sevDiff !== 0) return sevDiff;
    return b.confidence - a.confidence;
  });

  const activeEntries = bb.entries.filter((e) => e.status === "active");
  const entryTypes: Record<string, number> = {};
  for (const e of activeEntries) {
    entryTypes[e.type] = (entryTypes[e.type] ?? 0) + 1;
  }

  const withDoc = activeEntries.filter((e) => Boolean(e.source?.document)).length;
  const withEvidence = activeEntries.filter((e) =>
    Boolean(e.source?.evidence?.trim())
  ).length;
  const verifiedCount = activeEntries.filter((e) => e.verified === true).length;

  const categories = Object.keys(CATEGORY_META) as FindingCategory[];
  const categoryScores: CategoryScore[] = categories.map((cat) => {
    const list = findings.filter((f) => f.category === cat);
    const crit = list.filter((f) => f.severity === "critical").length;
    const high = list.filter((f) => f.severity === "high").length;
    const med = list.filter((f) => f.severity === "medium").length;
    const low = list.filter((f) => f.severity === "low").length;
    const penalty =
      crit * SEV_PENALTY.critical +
      high * SEV_PENALTY.high +
      med * SEV_PENALTY.medium +
      low * SEV_PENALTY.low;
    return {
      category: cat,
      label: CATEGORY_META[cat].label,
      score: Math.max(0, 100 - penalty),
      findings: list.length,
      critical: crit,
      high,
      medium: med,
      low,
    };
  });

  const weightedScore = Math.round(
    categoryScores.reduce(
      (sum, cs) => sum + cs.score * CATEGORY_META[cs.category].weight,
      0
    )
  );

  const summaryCounts = {
    total: findings.length,
    critical: findings.filter((f) => f.severity === "critical").length,
    high: findings.filter((f) => f.severity === "high").length,
    medium: findings.filter((f) => f.severity === "medium").length,
    low: findings.filter((f) => f.severity === "low").length,
  };

  const gateStatus: AuditReport["gateStatus"] =
    summaryCounts.critical > 0 || weightedScore < 60
      ? "BLOCK"
      : summaryCounts.high > 0 || weightedScore < 80
        ? "WARN"
        : "PASS";

  return {
    toolVersion: TOOL_VERSION,
    generatedAt: new Date().toISOString(),
    blackboard: {
      id: bb.id,
      format: bb.format,
      task: bb.task,
      iteration: bb.iteration,
      totalEntries: bb.entries.length,
      activeEntries: activeEntries.length,
      entryTypes,
      totalSignals: bb.signals.length,
      openSignals: bb.signals.filter((s) => s.status === "open").length,
      criticalSignals: bb.signals.filter(
        (s) => s.status === "open" && s.priority === "critical"
      ).length,
      addressedSignals: bb.signals.filter((s) => s.status === "addressed").length,
      expiredSignals: bb.signals.filter((s) => s.status === "expired").length,
      totalDocuments: bb.documents.length,
      fullyReadDocuments: bb.documents.filter((d) => d.readStatus === "fully_read")
        .length,
      provenanceRate:
        activeEntries.length > 0
          ? Math.round((withDoc / activeEntries.length) * 100)
          : 0,
      evidenceQuoteRate:
        activeEntries.length > 0
          ? Math.round((withEvidence / activeEntries.length) * 100)
          : 0,
      verifiedRate:
        activeEntries.length > 0
          ? Math.round((verifiedCount / activeEntries.length) * 100)
          : 0,
      tokensUsed: bb.tokensUsed,
    },
    readinessScore: weightedScore,
    grade: computeGrade(weightedScore),
    gateStatus,
    categoryScores,
    summaryCounts,
    entityClusters: entityRes.clusters,
    findings,
  };
}

export function generateBbPatch(
  report: AuditReport,
  severities: Severity[] = ["critical", "high", "medium", "low"]
): BbPatchFile {
  const allowed = new Set(severities);
  const selected = report.findings.filter((f) => allowed.has(f.severity));
  return {
    schema: "swarmlint-bb-patch/v1",
    target_tool: "@iqidis/blackboard-mcp:bb_write",
    generated_at: report.generatedAt,
    blackboard_id: report.blackboard.id,
    source_format: report.blackboard.format,
    findings_included: selected.length,
    entries: selected.map((f) => f.patchEntry),
    signals: selected.map((f) => ({
      type:
        f.category === "numeric_conflict"
          ? "contradiction_resolution"
          : f.category === "hygiene"
            ? "convergence_gap"
            : "question",
      priority:
        f.severity === "critical"
          ? "critical"
          : f.severity === "high"
            ? "high"
            : "medium",
      content: f.patchEntry.opens_questions[0] ?? f.recommendation,
      finding_id: f.id,
    })),
  };
}

export function formatMarkdownReport(report: AuditReport): string {
  const lines: string[] = [];
  const b = report.blackboard;
  lines.push(`# SwarmLint Audit Report — \`${b.id}\``);
  lines.push("");
  lines.push(
    `> **Readiness Score:** **${report.readinessScore}/100 (Grade ${report.grade})** | **Gate:** \`${report.gateStatus}\` | **Format:** \`${b.format}\` | **Iteration:** \`${b.iteration}\``
  );
  lines.push("");
  lines.push(`**Task:** ${b.task.slice(0, 320)}${b.task.length > 320 ? "…" : ""}`);
  lines.push("");
  lines.push("## Blackboard Snapshot Metrics");
  lines.push("");
  lines.push("| Metric | Value |");
  lines.push("|---|---:|");
  lines.push(`| Active / Total Entries | ${b.activeEntries} / ${b.totalEntries} |`);
  lines.push(
    `| Signals (Open / Critical / Addressed / Expired) | ${b.openSignals} / ${b.criticalSignals} / ${b.addressedSignals} / ${b.expiredSignals} |`
  );
  lines.push(`| Source Documents (Fully Read) | ${b.fullyReadDocuments} / ${b.totalDocuments} |`);
  lines.push(`| Provenance Rate (\`source.document\`) | ${b.provenanceRate}% |`);
  lines.push(`| Verbatim Quote Rate (\`source.evidence\`) | ${b.evidenceQuoteRate}% |`);
  lines.push(`| Findings Detected | ${report.summaryCounts.total} (${report.summaryCounts.critical} critical, ${report.summaryCounts.high} high, ${report.summaryCounts.medium} medium, ${report.summaryCounts.low} low) |`);
  lines.push("");
  lines.push("## Category Scores");
  lines.push("");
  lines.push("| Category | Score | Findings (C/H/M/L) |");
  lines.push("|---|---:|---:|");
  for (const cs of report.categoryScores) {
    lines.push(
      `| ${cs.label} | ${cs.score}/100 | ${cs.findings} (${cs.critical}/${cs.high}/${cs.medium}/${cs.low}) |`
    );
  }
  lines.push("");
  lines.push("## Findings");
  lines.push("");
  if (report.findings.length === 0) {
    lines.push("No unverified inconsistencies detected.");
  } else {
    for (const f of report.findings) {
      lines.push(`### [${f.severity.toUpperCase()}] ${f.id} — ${f.title}`);
      lines.push("");
      lines.push(`- **Rule:** \`${f.ruleId}\` | **Confidence:** ${(f.confidence * 100).toFixed(0)}%`);
      lines.push(`- **Summary:** ${f.summary}`);
      lines.push(`- **Action:** ${f.recommendation}`);
      if (f.entryIds.length > 0) {
        lines.push(`- **Entries:** ${f.entryIds.map((id) => `\`${id}\``).join(", ")}`);
      }
      if (f.documents.length > 0) {
        lines.push(`- **Documents:** ${f.documents.map((d) => `\`${d}\``).join(", ")}`);
      }
      lines.push("");
    }
  }
  lines.push("---");
  lines.push(`*Generated by SwarmLint v${report.toolVersion} at ${report.generatedAt}*`);
  return lines.join("\n");
}

export function generateVerificationPrompt(report: AuditReport): string {
  const highImpact = report.findings.filter(
    (f) => f.severity === "critical" || f.severity === "high" || f.severity === "medium"
  );
  const lines: string[] = [
    `# SwarmLint Verification Pass Prompt (Blackboard: ${report.blackboard.id})`,
    "",
    `You are running a final verification worker pass over blackboard \`${report.blackboard.id}\` (iteration ${report.blackboard.iteration}).`,
    `Before producing the final synthesis, resolve each audit finding below using \`bb_write\` (grounding every claim with \`source.document\` and \`source.evidence\`), and explicitly flag discrepancies, classifications, and statutory citations:`,
    "",
  ];
  for (let i = 0; i < Math.min(15, highImpact.length); i++) {
    const f = highImpact[i];
    lines.push(
      `${i + 1}. **[${f.severity.toUpperCase()} · ${f.id}]** ${f.title}`
    );
    lines.push(`   - Check entries: ${f.entryIds.join(", ") || "all relevant entries"}`);
    lines.push(`   - Required resolution: ${f.recommendation}`);
    lines.push("");
  }
  lines.push(
    "After addressing every item, re-run `swarmlint audit` and confirm zero unacknowledged `critical` or `high` findings."
  );
  return lines.join("\n");
}

export function diffSnapshots(before: AuditReport, after: AuditReport): SnapshotDiff {
  const beforeRules = new Set(before.findings.map((f) => f.ruleId));
  const afterRules = new Set(after.findings.map((f) => f.ruleId));
  const resolved = [...beforeRules].filter((r) => !afterRules.has(r));
  const added = [...afterRules].filter((r) => !beforeRules.has(r));
  return {
    beforeIteration: before.blackboard.iteration,
    afterIteration: after.blackboard.iteration,
    entryDelta: after.blackboard.totalEntries - before.blackboard.totalEntries,
    signalDelta: after.blackboard.totalSignals - before.blackboard.totalSignals,
    addressedDelta:
      after.blackboard.addressedSignals - before.blackboard.addressedSignals,
    findingDelta: after.summaryCounts.total - before.summaryCounts.total,
    scoreDelta: after.readinessScore - before.readinessScore,
    resolvedFindingRules: resolved,
    newFindingRules: added,
  };
}
