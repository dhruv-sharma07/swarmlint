import type { AuditFinding, NormalizedBlackboard } from "../types.js";

interface CitationRule {
  id: string;
  title: string;
  triggerRe: RegExp;
  citationRe: RegExp;
  expectedCitation: string;
  severity: "critical" | "high" | "medium";
  recommendation: string;
}

const CITATION_RULES: CitationRule[] = [
  {
    id: "pmsi_ucc_9_324",
    title: "PMSI Super-Priority Missing Statutory Citation",
    triggerRe: /\b(pmsi|purchase[\s-]money\s+security\s+interest)\b/i,
    citationRe: /\b(9-324|§\s*9-324|section\s+9-324)\b/i,
    expectedCitation: "UCC §9-324(a) (equipment/goods) or §9-324(b) (inventory)",
    severity: "high",
    recommendation:
      "Explicitly cite UCC §9-324(a) (or §9-324(b) for inventory) when analyzing PMSI super-priority relative to competing blanket liens.",
  },
  {
    id: "debtor_name_ucc_9_506",
    title: "Debtor Name / Search Logic Analysis Missing UCC §9-506(c) Citation",
    triggerRe: /\b(search\s+logic|debtor\s+name\s+(?:error|discrepanc|mismatch|omission)|seriously\s+misleading)\b/i,
    citationRe: /\b(9-506|§\s*9-506|section\s+9-506)\b/i,
    expectedCitation: "UCC §9-506(c) standard search-logic safe harbor",
    severity: "high",
    recommendation:
      "Run and explicitly cite the UCC §9-506(c) standard search-logic test to determine whether a debtor-name discrepancy renders a UCC-1 filing seriously misleading (even if lapsed).",
  },
  {
    id: "ofac_50_cfr",
    title: "OFAC 50% Rule Missing Legal Authority Reference",
    triggerRe: /\b(ofac\s+50%\s+rule|50%\s+rule\s+threshold)\b/i,
    citationRe: /\b(31\s+cfr|revised\s+guidance|eo\s*14024|executive\s+order|ofac\s+guidance|august\s+2014|50\s+percent\s+rule)\b/i,
    expectedCitation: "OFAC Revised Guidance on Entities Owned by Persons Whose Property Is Blocked (31 CFR / applicable EO)",
    severity: "medium",
    recommendation:
      "Attach the formal OFAC authority/guidance reference (and applicable Executive Order / 31 CFR citation) alongside the 50% Rule risk analysis.",
  },
  {
    id: "subordination_priority",
    title: "Subordination / Priority Claim Missing Section Citation",
    triggerRe: /\b(subordination\s+agreement|intercreditor|lien\s+priority\s+overlap)\b/i,
    citationRe: /\b(ucc\s*§?\s*9-\d+|section\s+\d+\.\d+|§\s*\d+)\b/i,
    expectedCitation: "applicable UCC Article 9 priority section (e.g., §9-322 / §9-339) or agreement section",
    severity: "medium",
    recommendation:
      "Cite the governing priority rule (e.g., UCC §9-322 first-to-file-or-perfect, §9-339 subordination) or the specific intercreditor agreement section.",
  },
];

export function detectCitationGaps(bb: NormalizedBlackboard): AuditFinding[] {
  const findings: AuditFinding[] = [];
  let seq = 1;

  for (const rule of CITATION_RULES) {
    const triggered: Array<{ entryId: string; doc: string; snippet: string; match: string }> = [];
    let hasCitationAnywhere = false;

    for (const e of bb.entries) {
      if (e.status !== "active") continue;
      if (rule.triggerRe.test(e.content)) {
        const m = e.content.match(rule.triggerRe);
        if (rule.citationRe.test(e.content)) {
          hasCitationAnywhere = true;
        }
        triggered.push({
          entryId: e.id,
          doc: e.source?.document ?? "",
          snippet: e.content.slice(0, 220),
          match: m?.[0] ?? rule.id,
        });
      }
    }

    if (triggered.length > 0 && !hasCitationAnywhere) {
      const sample = triggered.slice(0, 4);
      const docs = [...new Set(sample.map((t) => t.doc).filter(Boolean))];
      findings.push({
        id: `CIT-${String(seq++).padStart(3, "0")}`,
        category: "citation_gap",
        severity: rule.severity,
        title: rule.title,
        summary: `${triggered.length} active entry/entries discuss "${sample[0].match}" without citing ${rule.expectedCitation}.`,
        recommendation: rule.recommendation,
        confidence: 0.91,
        ruleId: `citation_gap.${rule.id}`,
        evidence: sample.map((t) => ({
          entryId: t.entryId,
          document: t.doc || undefined,
          snippet: t.snippet,
          highlight: t.match,
        })),
        entryIds: sample.map((t) => t.entryId),
        documents: docs,
        patchEntry: {
          type: "gap",
          label: `Add citation: ${rule.expectedCitation}`,
          content: `${triggered.length} entries reference "${sample[0].match}" without formal authority. Explicitly verify and cite ${rule.expectedCitation} in the final synthesis.`,
          confidence: 0.9,
          tags: ["swarmlint", "citation-gap", rule.id],
          supports_entries: sample.map((t) => t.entryId),
          opens_questions: [
            `Should ${rule.expectedCitation} be explicitly cited for the ${triggered.length} "${sample[0].match}" entries?`,
          ],
        },
      });
    }
  }

  return findings;
}
