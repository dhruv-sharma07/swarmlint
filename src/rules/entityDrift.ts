import type {
  AuditFinding,
  EntityCluster,
  FindingEvidence,
  NormalizedBlackboard,
  Severity,
} from "../types.js";

const LEGAL_SUFFIX_RE =
  /,?\s+\b(inc|incorporated|llc|llp|lp|ltd|limited|corp|corporation|co|company|plc|ag|sa|sarl|gmbh|nv|bv|pty|pvt\.?\s*ltd|pvt|private\s+limited|s\.a\.|l\.p\.|l\.l\.c\.)\.?$/i;

const ORG_TAIL_RE =
  /\b(LLC|LLP|LP|Inc\.?|Ltd\.?|Corp\.?|Corporation|Incorporated|AG|SA|GmbH|PLC|Pvt\.?\s*Ltd\.?|Industries|Solutions|Services|Holdings|Investments|Bank|Capital|Partners|Markets|Credit|Equipment|Finance|Logistics|Brokers|Underwriters|Group|Fund|Trust|Packaging|Trading|Analytics|Associ[eé]s)\b/;

const ENTITY_SPAN_RE =
  /\b([A-Z][A-Za-z0-9&'\-]+(?:\s+(?:[A-Z][A-Za-z0-9&'\.\-]+|of|and|&)){1,6})\b/g;

const SKIP_LEADING = new Set([
  "the",
  "this",
  "that",
  "section",
  "article",
  "filing",
  "seed",
  "table",
  "note",
  "figure",
  "screening",
  "schedule",
  "clause",
  "item",
  "exhibit",
  "annex",
  "part",
  "term",
  "credit",
  "loan",
  "draft",
  "final",
  "total",
  "per",
  "under",
  "first",
  "second",
  "third",
  "senior",
  "subordinated",
  "permitted",
  "blanket",
  "purchase",
  "ucc",
  "ofac",
  "united",
  "new",
  "due",
  "net",
  "annual",
  "monthly",
  "all",
  "any",
  "both",
  "for",
  "from",
  "with",
  "letter",
  "letters",
  "notice",
  "certificate",
  "agreement",
  "facility",
  "revolving",
  "pledge",
  "security",
  "intercreditor",
  "subordination",
]);

function cleanEntity(raw: string): string {
  return raw
    .replace(/\s+/g, " ")
    .replace(/[\s,;:.]+$/, "")
    .replace(/\s+,/g, ",")
    .trim();
}

function stripLegalSuffix(name: string): { core: string; suffix: string } {
  let core = name.trim();
  let suffix = "";
  while (true) {
    const m = core.match(LEGAL_SUFFIX_RE);
    if (!m) break;
    suffix = (m[0] + " " + suffix).trim();
    core = core.slice(0, m.index).replace(/[,\s]+$/, "").trim();
  }
  return { core, suffix };
}

function normalizePunctuation(s: string): string {
  return s
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[.,'"’\-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function stemToken(t: string): string {
  if (t.length <= 4) return t;
  return t.replace(/(ical|ic|tion|ment|ings|ing|ers|ies|es|s)$/, "");
}

function editDistance(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (Math.abs(m - n) > 4) return 99;
  const dp: number[] = Array.from({ length: n + 1 }, (_, i) => i);
  for (let i = 1; i <= m; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const temp = dp[j];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
      prev = temp;
    }
  }
  return dp[n];
}

function isNearToken(a: string, b: string): boolean {
  if (a === b) return true;
  const minLen = Math.min(a.length, b.length);
  if (minLen >= 6 && (a.startsWith(b) || b.startsWith(a))) return true;
  if (minLen >= 6 && stemToken(a) === stemToken(b)) return true;
  if (minLen >= 7 && editDistance(a, b) <= 2) return true;
  return false;
}

function looksLikeOrganization(name: string): boolean {
  const words = name.split(/\s+/);
  if (words.length < 2 || words.length > 7) return false;
  if (SKIP_LEADING.has(words[0].toLowerCase())) return false;
  if (/\b(?:letter|letters)\s+of\s+credit\b/i.test(name)) return false;
  if (/\b(?:events?|change)\s+of\s+/i.test(name)) return false;
  return ORG_TAIL_RE.test(name);
}

function trimTrailingNonOrg(raw: string): string {
  const trimmed = cleanEntity(raw);
  const words = trimmed.split(/\s+/);
  // Keep up to the last legal/org keyword if trailing noise follows
  let lastOrgIdx = -1;
  for (let i = 0; i < words.length; i++) {
    if (ORG_TAIL_RE.test(words[i])) lastOrgIdx = i;
  }
  if (lastOrgIdx >= 1) {
    return words.slice(0, lastOrgIdx + 1).join(" ").replace(/[,\s]+$/, "");
  }
  return trimmed;
}

interface VariantStats {
  name: string;
  count: number;
  documents: Set<string>;
  entryIds: Set<string>;
  sampleSnippet: string;
  sampleEntryId?: string;
  sampleDoc?: string;
}

function getOrCreate(
  map: Map<string, VariantStats>,
  name: string
): VariantStats {
  const existing = map.get(name);
  if (existing) return existing;
  const created: VariantStats = {
    name,
    count: 0,
    documents: new Set(),
    entryIds: new Set(),
    sampleSnippet: "",
  };
  map.set(name, created);
  return created;
}

function alreadyFlagged(
  bb: NormalizedBlackboard,
  a: string,
  b: string
): boolean {
  const aLow = a.toLowerCase();
  const bLow = b.toLowerCase();
  const aCore = stripLegalSuffix(a).core.toLowerCase();
  const bCore = stripLegalSuffix(b).core.toLowerCase();
  const markers = [
    "inconsisten",
    "discrepanc",
    "mismatch",
    "typo",
    "omit",
    "missing",
    "variant",
    "differs",
    "different name",
    "search logic",
    "distinct entity",
    "erroneous",
    "error",
    "instead of",
    "vs.",
    "vs ",
  ];
  for (const e of bb.entries) {
    if (e.status === "retracted" || e.status === "superseded") continue;
    const text = e.content.toLowerCase();
    const hasMarker = markers.some((m) => text.includes(m));
    if (!hasMarker) continue;
    if (text.includes(aLow) && text.includes(bLow)) return true;
    if (
      aCore === bCore &&
      text.includes(aCore) &&
      (text.includes("inc") ||
        text.includes("llc") ||
        text.includes("suffix") ||
        text.includes("legal name"))
    ) {
      return true;
    }
  }
  return false;
}

export function detectEntityDrift(bb: NormalizedBlackboard): {
  findings: AuditFinding[];
  clusters: EntityCluster[];
} {
  const stats = new Map<string, VariantStats>();
  const seedEntities = new Set<string>();

  for (const doc of bb.documents) {
    for (const ent of doc.keyEntities) {
      const cleaned = cleanEntity(ent);
      if (cleaned.length < 4 || !looksLikeOrganization(cleaned)) continue;
      seedEntities.add(cleaned);
      const st = getOrCreate(stats, cleaned);
      st.count += 1;
      st.documents.add(doc.name);
      if (!st.sampleSnippet) {
        st.sampleSnippet = `Listed in document structural_profile.key_entities of ${doc.name}`;
        st.sampleDoc = doc.name;
      }
    }
  }

  for (const entry of bb.entries) {
    if (entry.status === "retracted" || entry.status === "superseded") continue;
    const docName = entry.source?.document ?? "";
    const text = entry.content;

    // 1. Exact suffix variants of seeded entities and regex-extracted orgs
    const seenInEntry = new Set<string>();
    const matches = text.matchAll(ENTITY_SPAN_RE);
    for (const m of matches) {
      const candidate = trimTrailingNonOrg(m[1]);
      if (candidate.length < 6 || !looksLikeOrganization(candidate)) continue;
      if (seenInEntry.has(candidate)) continue;
      seenInEntry.add(candidate);
      const st = getOrCreate(stats, candidate);
      st.count += 1;
      if (docName) st.documents.add(docName);
      st.entryIds.add(entry.id);
      if (!st.sampleSnippet || st.sampleSnippet.startsWith("Listed in")) {
        st.sampleSnippet =
          text.length > 220 ? text.slice(0, 220).trim() + "…" : text;
        st.sampleEntryId = entry.id;
        st.sampleDoc = docName || undefined;
      }
    }

    // Also match bare core names of seeded orgs (e.g., "Pinnacle Industrial Solutions" without ", Inc.")
    for (const se of seedEntities) {
      const { core, suffix } = stripLegalSuffix(se);
      if (!suffix || core.split(/\s+/).length < 3) continue;
      if (seenInEntry.has(core)) continue;
      const escaped = core.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const bareRe = new RegExp(
        `\\b${escaped}(?!,?\\s+(?:Inc|LLC|LLP|LP|Ltd|Corp|Corporation|AG|SA|GmbH|PLC|Pvt)\\b)\\b`,
        "i"
      );
      if (bareRe.test(text)) {
        seenInEntry.add(core);
        const st = getOrCreate(stats, core);
        st.count += 1;
        if (docName) st.documents.add(docName);
        st.entryIds.add(entry.id);
        if (!st.sampleSnippet) {
          st.sampleSnippet =
            text.length > 220 ? text.slice(0, 220).trim() + "…" : text;
          st.sampleEntryId = entry.id;
          st.sampleDoc = docName || undefined;
        }
      }
    }
  }

  // Filter out weak one-off noise unless it came from document key_entities
  const candidates = [...stats.values()].filter(
    (s) => s.count >= 2 || seedEntities.has(s.name)
  );

  // Build union-find clusters
  const parent = candidates.map((_, i) => i);
  const find = (i: number): number =>
    parent[i] === i ? i : (parent[i] = find(parent[i]));
  const union = (a: number, b: number) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent[rb] = ra;
  };

  const pairDrift = new Map<
    string,
    EntityCluster["driftType"]
  >();

  for (let i = 0; i < candidates.length; i++) {
    const a = candidates[i].name;
    const aStrip = stripLegalSuffix(a);
    const aCoreNorm = normalizePunctuation(aStrip.core);
    const aTokens = aCoreNorm.split(" ").filter(Boolean);

    for (let j = i + 1; j < candidates.length; j++) {
      const b = candidates[j].name;
      if (a.toLowerCase() === b.toLowerCase()) continue;
      const bStrip = stripLegalSuffix(b);
      const bCoreNorm = normalizePunctuation(bStrip.core);
      const bTokens = bCoreNorm.split(" ").filter(Boolean);

      if (aTokens.length < 2 || bTokens.length < 2) continue;

      let drift: EntityCluster["driftType"] | null = null;

      if (aCoreNorm === bCoreNorm) {
        if (
          normalizePunctuation(aStrip.suffix) !==
          normalizePunctuation(bStrip.suffix)
        ) {
          drift = "legal_suffix";
        } else {
          drift = "punctuation";
        }
      } else if (aTokens.length === bTokens.length && aTokens.length >= 3) {
        let exact = 0;
        let nearOnly = 0;
        let diff = 0;
        for (let k = 0; k < aTokens.length; k++) {
          if (aTokens[k] === bTokens[k]) exact++;
          else if (isNearToken(aTokens[k], bTokens[k])) nearOnly++;
          else diff++;
        }
        // Only merge if at least 2 tokens match (avoid merging unrelated short names)
        if (exact >= 2 && nearOnly === 1 && diff === 0) {
          drift = "token_stem";
        } else if (exact >= 2 && diff === 1 && nearOnly === 0) {
          // e.g. "Pinnacle Industrial Solutions" vs "Pinnacle Industrial Services"
          if (
            aTokens[0] === bTokens[0] &&
            aTokens[1] === bTokens[1] &&
            aStrip.core.toLowerCase() !== bStrip.core.toLowerCase()
          ) {
            drift = "similar_name";
          }
        }
      }

      if (drift) {
        // Prioritize stronger drift labels
        const key = `${Math.min(i, j)}:${Math.max(i, j)}`;
        pairDrift.set(key, drift);
        union(i, j);
      }
    }
  }

  const groups = new Map<number, number[]>();
  for (let i = 0; i < candidates.length; i++) {
    const r = find(i);
    if (!groups.has(r)) groups.set(r, []);
    groups.get(r)!.push(i);
  }

  const clusters: EntityCluster[] = [];
  const findings: AuditFinding[] = [];
  let seq = 1;

  for (const idxs of groups.values()) {
    if (idxs.length < 2) continue;
    const members = idxs
      .map((i) => candidates[i])
      .sort((a, b) => {
        // Prefer fuller name with legal suffix, then higher count
        const aHasSuf = stripLegalSuffix(a.name).suffix ? 1 : 0;
        const bHasSuf = stripLegalSuffix(b.name).suffix ? 1 : 0;
        if (aHasSuf !== bHasSuf) return bHasSuf - aHasSuf;
        return b.count - a.count;
      });

    // Skip trivial comma-only pairs where both are actually equal after comma strip
    const uniqueNormalized = new Set(
      members.map((m) => normalizePunctuation(m.name))
    );
    if (uniqueNormalized.size < 2) continue;

    // Determine dominant drift type in cluster
    let driftType: EntityCluster["driftType"] = "punctuation";
    for (let x = 0; x < idxs.length; x++) {
      for (let y = x + 1; y < idxs.length; y++) {
        const dt = pairDrift.get(
          `${Math.min(idxs[x], idxs[y])}:${Math.max(idxs[x], idxs[y])}`
        );
        if (dt === "token_stem") driftType = "token_stem";
        else if (dt === "legal_suffix" && driftType !== "token_stem")
          driftType = "legal_suffix";
        else if (dt === "similar_name" && driftType === "punctuation")
          driftType = "similar_name";
      }
    }

    // Filter out generic "similar_name" clusters unless core prefix has 2+ distinctive words
    const canonical = members[0].name;
    // If a bare legal-suffix-omitted variant exists, prefer pairing it first
    const strippedCanonicalCore = normalizePunctuation(stripLegalSuffix(canonical).core);
    const suffixVariant = members
      .slice(1)
      .find((m) => normalizePunctuation(stripLegalSuffix(m.name).core) === strippedCanonicalCore);
    const alt = suffixVariant?.name ?? members[1].name;
    const docsUnion = new Set<string>();
    const idsUnion = new Set<string>();
    for (const m of members) {
      m.documents.forEach((d) => docsUnion.add(d));
      m.entryIds.forEach((e) => idsUnion.add(e));
    }

    const severity: Severity =
      driftType === "token_stem"
        ? "high"
        : driftType === "legal_suffix"
          ? "medium"
          : driftType === "similar_name"
            ? "medium"
            : "low";

    clusters.push({
      canonical,
      normalizedKey: normalizePunctuation(stripLegalSuffix(canonical).core),
      variants: members.map((m) => ({
        name: m.name,
        count: m.count,
        documents: [...m.documents],
        entryIds: [...m.entryIds].slice(0, 12),
      })),
      driftType,
      severity,
    });

    if (driftType === "punctuation") continue; // Cluster shown, no noisy finding

    const flagged = alreadyFlagged(bb, canonical, alt);
    if (flagged && driftType === "similar_name") continue;

    const evidence: FindingEvidence[] = members.slice(0, 3).map((m) => ({
      entryId: m.sampleEntryId,
      document: m.sampleDoc,
      snippet: m.sampleSnippet || m.name,
      highlight: m.name,
    }));

    const driftLabel =
      driftType === "token_stem"
        ? "Entity Name Variant Drift"
        : driftType === "legal_suffix"
          ? "Legal Suffix / Debtor Name Discrepancy"
          : "Confusable Similar Entity Name";

    const findingId = `ENT-${String(seq++).padStart(3, "0")}`;
    const alreadyNote = flagged
      ? " (Note: partial discrepancy text exists, verify explicit cross-reference.)"
      : " (No active blackboard entry explicitly flags this exact pair as an inconsistency.)";

    const extraNote =
      members.length > 2 ? ` (+${members.length - 2} more variant)` : "";
    findings.push({
      id: findingId,
      category: "entity_drift",
      severity: flagged ? "low" : severity,
      title: `${driftLabel}: "${canonical}" vs "${alt}"${extraNote}`,
      summary: `Found ${members.length} distinct surface forms for what appears to be the same organization (or a confusable entity) across ${docsUnion.size || 1} document(s).${alreadyNote}`,
      recommendation:
        driftType === "legal_suffix"
          ? `Confirm the exact legal registered name across all filings/documents. In secured-lending or UCC contexts, test whether omitting the legal suffix is "seriously misleading" under applicable search logic (e.g., UCC §9-506(c)).`
          : driftType === "token_stem"
            ? `Explicitly record a canonical-name discrepancy note linking "${canonical}" and "${alt}", and verify whether the mismatch reflects a drafting typo, abbreviated trade name, or distinct legal entity.`
            : `Confirm whether "${canonical}" and "${alt}" are separate entities returned by search/screening logic or an erroneous filing/alias.`,
      confidence: driftType === "token_stem" ? 0.92 : driftType === "legal_suffix" ? 0.89 : 0.78,
      ruleId: `entity_drift.${driftType}`,
      evidence,
      entryIds: [...idsUnion].slice(0, 12),
      documents: [...docsUnion],
      patchEntry: {
        type: "gap",
        label: `Verify entity variant: ${alt} vs ${canonical}`,
        content: `Unresolved ${driftType.replace("_", " ")} discrepancy detected between "${canonical}" and "${alt}" across ${[...docsUnion].join(", ") || "blackboard entries"}. Confirm exact legal name and flag explicitly in final synthesis.`,
        confidence: 0.9,
        tags: ["swarmlint", "entity-drift", driftType],
        supports_entries: [...idsUnion].slice(0, 6),
        opens_questions: [
          `Are "${canonical}" and "${alt}" the exact same legal entity, and should this naming discrepancy be flagged explicitly in the final report?`,
        ],
      },
    });
  }

  return {
    findings: findings.slice(0, 20),
    clusters: clusters
      .sort((a, b) => b.variants.length - a.variants.length)
      .slice(0, 25),
  };
}
