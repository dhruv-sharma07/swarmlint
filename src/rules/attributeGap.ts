import type { AuditFinding, NormalizedBlackboard } from "../types.js";

const COUNTRIES = [
  "Switzerland",
  "Swiss",
  "France",
  "French",
  "Russia",
  "Russian",
  "Germany",
  "German",
  "United Kingdom",
  "UK",
  "British",
  "USA",
  "United States",
  "US",
  "UAE",
  "Pakistan",
  "India",
  "China",
  "Iran",
  "Cyprus",
  "Luxembourg",
  "Singapore",
  "Panama",
  "BVI",
];

const SLASH_COUNTRY_RE = new RegExp(
  `\\b(${COUNTRIES.join("|")})\\s*/\\s*(${COUNTRIES.join("|")})\\b`,
  "i"
);

const BANK_RE = /\b([A-Z][A-Za-z&'\-]+\s+(?:[A-Z][A-Za-z&'\-]+\s+)?National\s+Bank)\b/g;

export function detectAttributeGaps(bb: NormalizedBlackboard): AuditFinding[] {
  const findings: AuditFinding[] = [];
  let seq = 1;

  // 1. Slash-separated multi-country nationalities missing explicit "dual nationality" synthesis
  const hasDualSynthesis = bb.entries.some(
    (e) =>
      e.status === "active" &&
      /\bdual[\s-](?:nationality|national|citizenship|citizen)\b/i.test(e.content)
  );
  if (!hasDualSynthesis) {
    const dualHits = bb.entries.filter(
      (e) => e.status === "active" && SLASH_COUNTRY_RE.test(e.content)
    );
    if (dualHits.length > 0) {
      const sample = dualHits.slice(0, 3);
      const match = sample[0].content.match(SLASH_COUNTRY_RE);
      findings.push({
        id: `ATT-${String(seq++).padStart(3, "0")}`,
        category: "attribute_gap",
        severity: "medium",
        title: `Implicit Dual Nationality Not Classified ("${match?.[0]}")`,
        summary: `${dualHits.length} entry/entries record slash-separated countries/nationalities ("${match?.[0]}") without an active entry explicitly classifying dual nationality or dual citizenship.`,
        recommendation:
          "Distinguish nationality vs country of residence explicitly, and if a person holds both citizenships, flag dual nationality explicitly in the final profile.",
        confidence: 0.85,
        ruleId: "attribute_gap.dual_nationality",
        evidence: sample.map((e) => ({
          entryId: e.id,
          document: e.source?.document || undefined,
          snippet: e.content.slice(0, 220),
          highlight: e.content.match(SLASH_COUNTRY_RE)?.[0],
        })),
        entryIds: sample.map((e) => e.id),
        documents: [
          ...new Set(sample.map((e) => e.source?.document).filter(Boolean) as string[]),
        ],
        patchEntry: {
          type: "gap",
          label: `Classify multi-country entry (${match?.[0]})`,
          content: `Entry ${sample[0].id} records "${match?.[0]}" without stating whether it denotes dual nationality vs residence. Verify and explicitly classify in the final report.`,
          confidence: 0.85,
          tags: ["swarmlint", "attribute-gap", "dual-nationality"],
          supports_entries: sample.map((e) => e.id),
          opens_questions: [
            `Does "${match?.[0]}" in ${sample[0].id} indicate dual citizenship/nationality that must be explicitly stated?`,
          ],
        },
      });
    }
  }

  // 2. "National Bank" charter classification check (e.g., OCC-chartered)
  const banks = new Map<string, { entryId: string; doc: string; snippet: string }>();
  for (const e of bb.entries) {
    if (e.status !== "active") continue;
    for (const m of e.content.matchAll(BANK_RE)) {
      const name = m[1].replace(/^The\s+/i, "").trim();
      if (!banks.has(name)) {
        banks.set(name, {
          entryId: e.id,
          doc: e.source?.document ?? "",
          snippet: e.content.slice(0, 220),
        });
      }
    }
  }
  for (const [bankName, info] of banks.entries()) {
    const hasCharter = bb.entries.some(
      (e) =>
        e.status === "active" &&
        e.content.toLowerCase().includes(bankName.toLowerCase()) &&
        /\b(occ[\s-]chartered|office of the comptroller|federal charter|national banking association|charter type)\b/i.test(
          e.content
        )
    );
    if (!hasCharter) {
      findings.push({
        id: `ATT-${String(seq++).padStart(3, "0")}`,
        category: "attribute_gap",
        severity: "low",
        title: `Bank Charter Type Missing for "${bankName}"`,
        summary: `"${bankName}" is referenced across the blackboard without explicitly confirming its regulatory charter classification (e.g., OCC-chartered national bank).`,
        recommendation: `Add an explicit entity-classification entry confirming ${bankName}'s charter status and regulator (e.g., OCC for US National Banks).`,
        confidence: 0.76,
        ruleId: "attribute_gap.bank_charter",
        evidence: [
          {
            entryId: info.entryId,
            document: info.doc || undefined,
            snippet: info.snippet,
            highlight: bankName,
          },
        ],
        entryIds: [info.entryId],
        documents: info.doc ? [info.doc] : [],
        patchEntry: {
          type: "gap",
          label: `Confirm regulatory charter for ${bankName}`,
          content: `"${bankName}" appears without an explicit charter classification (e.g., OCC-chartered national bank). Add formal regulatory/charter status to the entity profile.`,
          confidence: 0.78,
          tags: ["swarmlint", "attribute-gap", "bank-charter"],
          supports_entries: [info.entryId],
          opens_questions: [
            `What is the formal charter/regulator classification of ${bankName}?`,
          ],
        },
      });
    }
  }

  // 3. Blanket-lien / "all assets" scope vs subsidiary guarantors
  const blanketEntries = bb.entries.filter(
    (e) =>
      e.status === "active" &&
      /\b(blanket\s+lien|all\s+personal\s+property|all\s+assets)\b/i.test(e.content)
  );
  const subEntries = bb.entries.filter(
    (e) =>
      e.status === "active" &&
      /\b(subsidiary\s+guarantor|guarantor\s+subsidiar|subsidiaries'?s?\s+assets)\b/i.test(
        e.content
      )
  );
  if (blanketEntries.length > 0 && subEntries.length > 0) {
    const scopeChecked = bb.entries.some(
      (e) =>
        e.status === "active" &&
        /\b(blanket|all\s+personal\s+property)\b/i.test(e.content) &&
        /\b(does\s+not\s+(?:cover|encumber|extend\s+to)|limited\s+to\s+(?:the\s+)?(?:borrower|parent)|excluding\s+subsidiar|only\s+covers\s+parent)\b/i.test(
          e.content
        )
    );
    if (!scopeChecked) {
      const bSample = blanketEntries[0];
      const sSample = subEntries[0];
      findings.push({
        id: `ATT-${String(seq++).padStart(3, "0")}`,
        category: "attribute_gap",
        severity: "high",
        title: "Blanket Lien Scope vs Subsidiary Guarantors Unverified",
        summary: `Blanket/"all assets" liens (${blanketEntries.length} entries) and subsidiary guarantors (${subEntries.length} entries) coexist without an explicit statement verifying whether each blanket lien encumbers subsidiary assets.`,
        recommendation:
          "Audit every UCC-1 / blanket lien filing individually to verify whether it covers only the parent borrower or also extends to subsidiary guarantors' assets.",
        confidence: 0.87,
        ruleId: "attribute_gap.blanket_lien_subsidiary_scope",
        evidence: [
          {
            entryId: bSample.id,
            document: bSample.source?.document || undefined,
            snippet: bSample.content.slice(0, 220),
            highlight: "blanket lien",
          },
          {
            entryId: sSample.id,
            document: sSample.source?.document || undefined,
            snippet: sSample.content.slice(0, 220),
            highlight: "subsidiary",
          },
        ],
        entryIds: [bSample.id, sSample.id],
        documents: [
          ...new Set(
            [bSample.source?.document, sSample.source?.document].filter(
              Boolean
            ) as string[]
          ),
        ],
        patchEntry: {
          type: "gap",
          label: "Verify blanket lien coverage on subsidiary guarantors",
          content: `Confirm per-filing whether blanket/"all personal property" liens extend to subsidiary guarantor assets or are limited strictly to the parent debtor entity.`,
          confidence: 0.88,
          tags: ["swarmlint", "attribute-gap", "collateral-scope"],
          supports_entries: [bSample.id, sSample.id],
          opens_questions: [
            "Does each blanket lien filing cover only the parent entity or also encumber subsidiary guarantors' assets?",
          ],
        },
      });
    }
  }

  return findings;
}
