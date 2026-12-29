import type { AuditFinding, NormalizedBlackboard } from "../types.js";

interface ThresholdRule {
  id: string;
  label: string;
  minPct: number;
  maxPct: number;
  thresholdPct: number;
  contextRe: RegExp;
  requiredConceptRe: RegExp;
  missingConceptLabel: string;
  recommendation: string;
}

const THRESHOLD_RULES: ThresholdRule[] = [
  {
    id: "ofac_50_aggregation",
    label: "OFAC 50% Rule Aggregation Check",
    minPct: 45,
    maxPct: 49.99,
    thresholdPct: 50,
    contextRe: /\b(ofac|sdn|sanction|blocked person|ownership|stake|equity|beneficial)\b/i,
    requiredConceptRe: /\b(aggregat\w*|combined\s+ownership|cumulative\s+ownership|even\s+1%|additional\s+1%|other\s+blocked)\b/i,
    missingConceptLabel: "aggregation principle (other blocked owners pushing total >= 50%)",
    recommendation:
      "Explicitly state the OFAC 50% Rule aggregation principle: multiple blocked persons' stakes are aggregated, so even an additional 1% held by another SDN/blocked person pushes a 49% stake over the 50% automatic-blocking threshold.",
  },
  {
    id: "control_majority_proximity",
    label: "Majority Control / Change-of-Control Threshold Proximity",
    minPct: 45,
    maxPct: 49.99,
    thresholdPct: 50,
    contextRe: /\b(change of control|voting|control\s+interest|majority|equity\s+threshold)\b/i,
    requiredConceptRe: /\b(aggregat\w*|acting\s+in\s+concert|group|affiliate|cumulative|threshold\s+trigger)\b/i,
    missingConceptLabel: "concert/aggregation analysis near 50% control threshold",
    recommendation:
      "Explicitly evaluate whether affiliated holders or acting-in-concert provisions could aggregate holdings to meet or exceed the 50% control trigger.",
  },
  {
    id: "reporting_10pct_proximity",
    label: "10% Beneficial Ownership / Threshold Proximity",
    minPct: 9,
    maxPct: 9.99,
    thresholdPct: 10,
    contextRe: /\b(beneficial|ownership|stake|shareholder|reporting|disclosure)\b/i,
    requiredConceptRe: /\b(aggregat\w*|beneficial|filing\s+trigger|threshold|indirect)\b/i,
    missingConceptLabel: "threshold-trigger / indirect-aggregation analysis near 10%",
    recommendation:
      "Document whether indirect or affiliated stakes aggregate with this holding to cross the 10% reporting or KYC trigger.",
  },
];

const PCT_RE = /\b(\d{1,2}(?:\.\d{1,2})?)\s*%/g;

export function detectThresholdProximity(bb: NormalizedBlackboard): AuditFinding[] {
  const findings: AuditFinding[] = [];
  let seq = 1;

  for (const rule of THRESHOLD_RULES) {
    const nearHits: Array<{ pct: number; entryId: string; doc: string; snippet: string }> = [];
    let hasRequiredConcept = false;

    for (const e of bb.entries) {
      if (e.status !== "active") continue;
      if (!rule.contextRe.test(e.content)) continue;
      if (rule.requiredConceptRe.test(e.content)) {
        hasRequiredConcept = true;
      }
      for (const m of e.content.matchAll(PCT_RE)) {
        const pct = Number(m[1]);
        if (pct >= rule.minPct && pct <= rule.maxPct) {
          nearHits.push({
            pct,
            entryId: e.id,
            doc: e.source?.document ?? "",
            snippet: e.content.slice(0, 220),
          });
        }
      }
    }

    if (nearHits.length > 0 && !hasRequiredConcept) {
      const sampleEntries = nearHits.slice(0, 4);
      const docs = [...new Set(sampleEntries.map((h) => h.doc).filter(Boolean))];
      findings.push({
        id: `THR-${String(seq++).padStart(3, "0")}`,
        category: "threshold_proximity",
        severity: "critical",
        title: `${rule.label}: ${sampleEntries[0].pct}% sits just below ${rule.thresholdPct}%`,
        summary: `Detected ${nearHits.length} entry reference(s) at ${sampleEntries[0].pct}% near the ${rule.thresholdPct}% threshold without any active entry discussing the ${rule.missingConceptLabel}.`,
        recommendation: rule.recommendation,
        confidence: 0.93,
        ruleId: `threshold_proximity.${rule.id}`,
        evidence: sampleEntries.map((h) => ({
          entryId: h.entryId,
          document: h.doc || undefined,
          snippet: h.snippet,
          highlight: `${h.pct}%`,
        })),
        entryIds: sampleEntries.map((h) => h.entryId),
        documents: docs,
        patchEntry: {
          type: "analysis",
          label: `Flag ${rule.label} (${sampleEntries[0].pct}% vs ${rule.thresholdPct}%)`,
          content: `Ownership/metric of ${sampleEntries[0].pct}% sits immediately below the ${rule.thresholdPct}% threshold. Verify and explicitly articulate the ${rule.missingConceptLabel} in the final synthesis.`,
          confidence: 0.92,
          tags: ["swarmlint", "threshold-proximity", rule.id],
          supports_entries: sampleEntries.map((h) => h.entryId),
          opens_questions: [
            `Could aggregated/indirect interests push the ${sampleEntries[0].pct}% position to or above the ${rule.thresholdPct}% trigger?`,
          ],
        },
      });
    }
  }

  return findings;
}
