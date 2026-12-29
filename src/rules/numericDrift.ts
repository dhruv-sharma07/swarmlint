import type { AuditFinding, NormalizedBlackboard } from "../types.js";

const MONEY_RE = /\$\s?(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)\s*(million|billion|thousand|mm|mn|bn|k|m|b)?\b/gi;
const BPS_RE = /\bSOFR\s*\+\s*(\d{2,4})\s*(?:bps|bp|basis\s+points)?\b/gi;
const UNDISCLOSED_RE = /\b(undisclosed|not\s+disclosed|not\s+stated|amount\s+unknown|not\s+specified|no\s+amount)\b/i;
const SUBJECT_STOP = new Set([
  "the",
  "under",
  "with",
  "from",
  "total",
  "annual",
  "first",
  "second",
  "proposed",
  "draft",
  "term",
  "senior",
  "administrative",
  "finance",
  "credit",
  "credit corp",
  "equipment",
  "industrial",
  "national",
  "bank",
  "fund",
  "loan",
  "note",
  "packaging",
  "filing",
  "several",
  "however",
  "although",
  "current",
  "original",
  "outstanding",
  "principal",
]);

function parseMoneyValue(numStr: string, unitRaw?: string): number {
  const base = Number(numStr.replace(/,/g, ""));
  if (!Number.isFinite(base)) return 0;
  const u = (unitRaw ?? "").toLowerCase();
  if (u === "billion" || u === "bn" || u === "b") return base * 1_000_000_000;
  if (u === "million" || u === "mm" || u === "mn" || u === "m") return base * 1_000_000;
  if (u === "thousand" || u === "k") return base * 1_000;
  return base;
}

function formatMoney(v: number): string {
  if (v >= 1_000_000_000) return `$${(v / 1_000_000_000).toFixed(2).replace(/\.00$/, "")}B`;
  if (v >= 1_000_000) return `$${(v / 1_000_000).toFixed(2).replace(/\.00$/, "")}M`;
  return `$${v.toLocaleString("en-US")}`;
}

function extractSubjectTokens(text: string): string[] {
  const hits = text.match(/\b[A-Z][a-z]{3,}(?:\s+[A-Z][a-z]{3,})?\b/g) ?? [];
  return hits
    .map((h) => h.toLowerCase())
    .filter((h) => {
      if (SUBJECT_STOP.has(h)) return false;
      const first = h.split(" ")[0];
      return !SUBJECT_STOP.has(first) && h.length >= 6;
    })
    .slice(0, 3);
}

const FEE_TOPICS: Array<{ key: string; label: string; re: RegExp }> = [
  { key: "agency_fee", label: "Administrative Agent / Agency Fee", re: /\b(agency fee|administrative agent fee|agent fee)\b/i },
  { key: "upfront_fee", label: "Upfront Fee / OID", re: /\b(upfront fee|oid|original issue discount)\b/i },
  { key: "commitment_fee", label: "Commitment / Tick Fee", re: /\b(commitment fee|ticking fee|unused fee)\b/i },
  { key: "soft_call", label: "Soft Call / Prepayment Premium", re: /\b(soft call|prepayment premium|call protection)\b/i },
];

export function detectNumericConflicts(bb: NormalizedBlackboard): AuditFinding[] {
  const findings: AuditFinding[] = [];
  let seq = 1;

  // 1. SOFR + bps divergence across active entries
  const sofrRecords: Array<{ bps: number; entryId: string; doc: string; snippet: string }> = [];
  for (const e of bb.entries) {
    if (e.status !== "active") continue;
    for (const m of e.content.matchAll(BPS_RE)) {
      const bps = Number(m[1]);
      if (bps >= 50 && bps <= 2000) {
        sofrRecords.push({
          bps,
          entryId: e.id,
          doc: e.source?.document ?? "",
          snippet: e.content.slice(0, 200),
        });
      }
    }
  }
  const uniqueBps = [...new Set(sofrRecords.map((r) => r.bps))].sort((a, b) => a - b);
  if (uniqueBps.length >= 2) {
    const samples = uniqueBps.slice(0, 4).map((bps) => sofrRecords.find((r) => r.bps === bps)!);
    const docs = [...new Set(samples.map((s) => s.doc).filter(Boolean))];
    const alreadyReconciled = bb.entries.some(
      (e) =>
        e.type === "analysis" &&
        /sofr/i.test(e.content) &&
        /increase|deviat|delta|bps|higher|mismatch|conflict/i.test(e.content)
    );
    if (!alreadyReconciled) {
      findings.push({
        id: `NUM-${String(seq++).padStart(3, "0")}`,
        category: "numeric_conflict",
        severity: "high",
        title: `Rate Spread Divergence: ${uniqueBps.map((b) => `SOFR+${b}`).join(" vs ")}`,
        summary: `Multiple distinct SOFR spread figures (${uniqueBps.join(", ")} bps) appear across ${docs.length || 1} document(s) without an explicit delta/deviation analysis entry.`,
        recommendation: `Reconcile baseline vs final SOFR spread across source documents and record the exact bps variance.`,
        confidence: 0.9,
        ruleId: "numeric_conflict.sofr_spread",
        evidence: samples.map((s) => ({
          entryId: s.entryId,
          document: s.doc || undefined,
          snippet: s.snippet,
          highlight: `SOFR+${s.bps}`,
        })),
        entryIds: samples.map((s) => s.entryId),
        documents: docs,
        patchEntry: {
          type: "gap",
          label: `Reconcile SOFR spread divergence (${uniqueBps.join(" vs ")} bps)`,
          content: `Observed SOFR spread values [${uniqueBps.map((b) => `SOFR+${b}`).join(", ")}] across ${docs.join(", ")}. Confirm baseline vs drafted rate and quantify any unauthorized variance.`,
          confidence: 0.9,
          tags: ["swarmlint", "numeric-conflict", "sofr"],
          supports_entries: samples.map((s) => s.entryId),
          opens_questions: [
            `Which SOFR spread (${uniqueBps.join(" vs ")} bps) governs, and is the difference an intentional revision or deviation?`,
          ],
        },
      });
    }
  }

  // 2. Recurring fee topic monetary drift
  for (const topic of FEE_TOPICS) {
    const vals = new Map<number, { entryId: string; doc: string; snippet: string; raw: string }>();
    for (const e of bb.entries) {
      if (e.status !== "active" || !topic.re.test(e.content)) continue;
      for (const m of e.content.matchAll(MONEY_RE)) {
        const val = parseMoneyValue(m[1], m[2]);
        if (val >= 1000 && !vals.has(val)) {
          vals.set(val, {
            entryId: e.id,
            doc: e.source?.document ?? "",
            snippet: e.content.slice(0, 220),
            raw: m[0],
          });
        }
      }
    }
    if (vals.size >= 2) {
      const entriesList = [...vals.entries()].sort((a, b) => a[0] - b[0]).slice(0, 4);
      const alreadyNoted = bb.entries.some(
        (e) =>
          e.type === "analysis" &&
          topic.re.test(e.content) &&
          /deviat|mismatch|discrepanc|reduced|increased|differs|vs\./i.test(e.content)
      );
      if (alreadyNoted) continue;
      const docs = [...new Set(entriesList.map(([, v]) => v.doc).filter(Boolean))];
      findings.push({
        id: `NUM-${String(seq++).padStart(3, "0")}`,
        category: "numeric_conflict",
        severity: "high",
        title: `${topic.label} Drift: ${entriesList.map(([k]) => formatMoney(k)).join(" vs ")}`,
        summary: `Different dollar amounts (${entriesList.map(([k]) => formatMoney(k)).join(", ")}) are recorded for ${topic.label} across ${docs.length || 1} document(s) without a linked deviation note.`,
        recommendation: `Cross-check ${topic.label} values between the baseline document and operative agreement and document whether the variance is authorized.`,
        confidence: 0.86,
        ruleId: `numeric_conflict.${topic.key}`,
        evidence: entriesList.map(([, v]) => ({
          entryId: v.entryId,
          document: v.doc || undefined,
          snippet: v.snippet,
          highlight: v.raw,
        })),
        entryIds: entriesList.map(([, v]) => v.entryId),
        documents: docs,
        patchEntry: {
          type: "gap",
          label: `Verify ${topic.label} dollar variance`,
          content: `Multiple values detected for ${topic.label}: ${entriesList.map(([k]) => formatMoney(k)).join(" vs ")}. Add explicit deviation analysis referencing exact sections.`,
          confidence: 0.86,
          tags: ["swarmlint", "numeric-conflict", topic.key],
          supports_entries: entriesList.map(([, v]) => v.entryId),
          opens_questions: [
            `Why does ${topic.label} appear as ${entriesList.map(([k]) => formatMoney(k)).join(" and ")} across documents?`,
          ],
        },
      });
    }
  }

  // 3. "Undisclosed / unknown amount" vs explicit dollar amount in same clause for the same subject
  const moneyBySubject = new Map<
    string,
    { amount: number; raw: string; entryId: string; doc: string; snippet: string }
  >();
  for (const e of bb.entries) {
    if (e.status !== "active") continue;
    const clauses = e.content.split(/(?<=[.;])\s+/);
    for (const clause of clauses) {
      const amounts = [...clause.matchAll(MONEY_RE)]
        .map((m) => ({ amount: parseMoneyValue(m[1], m[2]), raw: m[0] }))
        .filter((x) => x.amount >= 50_000);
      if (amounts.length !== 1) continue;
      for (const subj of extractSubjectTokens(clause)) {
        if (!moneyBySubject.has(subj)) {
          moneyBySubject.set(subj, {
            ...amounts[0],
            entryId: e.id,
            doc: e.source?.document ?? "",
            snippet: clause.slice(0, 220),
          });
        }
      }
    }
  }

  const flaggedSubjects = new Set<string>();
  for (const e of bb.entries) {
    if (e.status !== "active" || !UNDISCLOSED_RE.test(e.content)) continue;
    if (!/\b(amount|balance|principal|note|debt|loan|facility)\b/i.test(e.content)) continue;
    const clauses = e.content.split(/(?<=[.;])\s+/).filter((c) => UNDISCLOSED_RE.test(c));
    for (const clause of clauses) {
      for (const subj of extractSubjectTokens(clause)) {
        if (flaggedSubjects.has(subj)) continue;
        const match = moneyBySubject.get(subj);
        if (match && match.entryId !== e.id) {
          flaggedSubjects.add(subj);
          const docs = [
            ...new Set([e.source?.document, match.doc].filter(Boolean) as string[]),
          ];
          findings.push({
            id: `NUM-${String(seq++).padStart(3, "0")}`,
            category: "numeric_conflict",
            severity: "medium",
            title: `Undisclosed Amount vs Recorded Figure (${formatMoney(match.amount)}) for "${subj}"`,
            summary: `Entry ${e.id} states an amount is undisclosed/unknown, while entry ${match.entryId} records ${match.raw} alongside "${subj}". Verify original principal vs outstanding balance.`,
            recommendation: `Cross-check ${e.id} against ${match.entryId} before reporting the amount as undisclosed (distinguish original principal vs current outstanding balance).`,
            confidence: 0.74,
            ruleId: "numeric_conflict.undisclosed_vs_present",
            evidence: [
              {
                entryId: e.id,
                document: e.source?.document || undefined,
                snippet: clause.slice(0, 220),
                highlight: clause.match(UNDISCLOSED_RE)?.[0],
              },
              {
                entryId: match.entryId,
                document: match.doc || undefined,
                snippet: match.snippet,
                highlight: match.raw,
              },
            ],
            entryIds: [e.id, match.entryId],
            documents: docs,
            patchEntry: {
              type: "gap",
              label: `Cross-check undisclosed amount for ${subj}`,
              content: `Entry ${e.id} reports an undisclosed/unknown figure for "${subj}", but ${match.entryId} cites ${match.raw}. Verify whether original principal vs current balance is disclosed.`,
              confidence: 0.75,
              tags: ["swarmlint", "numeric-conflict", "undisclosed-check"],
              supports_entries: [e.id, match.entryId],
              opens_questions: [
                `Does ${match.raw} in ${match.entryId} resolve the undisclosed amount noted in ${e.id}?`,
              ],
            },
          });
          if (findings.length >= 8) return findings;
        }
      }
    }
  }

  return findings;
}
