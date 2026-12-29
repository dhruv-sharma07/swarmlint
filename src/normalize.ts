import type {
  EntryType,
  NormalizedBlackboard,
  NormalizedDocument,
  NormalizedEntry,
  NormalizedSignal,
  SourceFormat,
} from "./types.js";

const VALID_TYPES = new Set<EntryType>([
  "observation",
  "analysis",
  "calculation",
  "strategy",
  "gap",
]);

function asRecord(v: unknown): Record<string, unknown> | null {
  return v !== null && typeof v === "object" && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : null;
}

function asStrArray(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  return v.filter((x): x is string => typeof x === "string" && x.length > 0);
}

function normalizePriority(v: unknown): NormalizedSignal["priority"] {
  const s = String(v ?? "medium").toLowerCase();
  if (s === "critical" || s === "high" || s === "medium" || s === "low") {
    return s;
  }
  return "medium";
}

function normalizeSignalStatus(v: unknown): NormalizedSignal["status"] {
  const s = String(v ?? "open").toLowerCase();
  if (s === "addressed" || s === "resolved" || s === "closed") return "addressed";
  if (s === "expired" || s === "stale") return "expired";
  return "open";
}

function normalizeReadStatus(
  v: unknown,
  sectionsRead: string[],
  sectionsUnread: string[]
): NormalizedDocument["readStatus"] {
  const s = String(v ?? "").toLowerCase();
  if (s === "fully_read" || s === "complete") return "fully_read";
  if (s === "partially_read" || s === "partial") return "partially_read";
  if (s === "unread") return "unread";
  if (sectionsUnread.length === 0 && sectionsRead.length > 0) return "fully_read";
  if (sectionsRead.length > 0) return "partially_read";
  return "unread";
}

/**
 * Normalizes both `@iqidis/blackboard-mcp` Blackboard JSON and
 * `dl1683/irys-stateful-swarms` pipeline snapshot JSON into one unified schema.
 */
export function normalizeBlackboard(
  raw: unknown,
  fallbackId = "blackboard"
): NormalizedBlackboard {
  const obj = asRecord(raw);
  if (!obj) {
    throw new Error("Invalid blackboard input: expected a JSON object.");
  }

  const rawEntries = Array.isArray(obj.entries) ? obj.entries : [];
  const rawSignals = Array.isArray(obj.signals) ? obj.signals : [];
  const rawDocs = Array.isArray(obj.documents) ? obj.documents : [];

  const hasSwarmsShape =
    "task_instruction" in obj ||
    rawEntries.some((e) => {
      const r = asRecord(e);
      return r !== null && (asRecord(r.created_by) !== null || "epistemic" in r);
    });
  const format: SourceFormat = hasSwarmsShape ? "stateful-swarms" : "blackboard-mcp";

  const entries: NormalizedEntry[] = [];
  for (let i = 0; i < rawEntries.length; i++) {
    const r = asRecord(rawEntries[i]);
    if (!r) continue;
    const rawType = String(r.type ?? "observation").toLowerCase() as EntryType;
    const type: EntryType = VALID_TYPES.has(rawType) ? rawType : "observation";

    const srcObj = asRecord(r.source);
    const source = srcObj
      ? {
          document: String(srcObj.document ?? ""),
          section: String(srcObj.section ?? ""),
          evidence: String(srcObj.evidence ?? ""),
        }
      : null;

    const cbObj = asRecord(r.created_by);
    const workerId = cbObj
      ? String(cbObj.worker_id ?? "unknown")
      : String(r.created_by ?? "unknown");
    const iteration =
      typeof r.iteration === "number"
        ? r.iteration
        : cbObj && typeof cbObj.iteration === "number"
          ? cbObj.iteration
          : 0;

    const confRaw = typeof r.confidence === "number" ? r.confidence : 0.7;
    const confidence = Math.max(0, Math.min(1, confRaw));

    const verified =
      typeof r.verified === "boolean"
        ? r.verified
        : r.verified === "true"
          ? true
          : r.verified === "false"
            ? false
            : null;

    entries.push({
      id: String(r.id ?? `e_${i}`),
      type,
      label: String(r.label ?? ""),
      content: String(r.content ?? ""),
      source,
      confidence,
      status: String(r.status ?? "active").toLowerCase(),
      verified,
      tags: asStrArray(r.tags),
      workerId,
      iteration,
      supports: asStrArray(r.supports_entries ?? r.supports),
      contradicts: asStrArray(r.contradicts_entries ?? r.contradicts),
      supersedes: asStrArray(r.supersedes_entries ?? r.supersedes),
      addressesSignals: asStrArray(r.addresses_signals),
    });
  }

  const signals: NormalizedSignal[] = [];
  for (let i = 0; i < rawSignals.length; i++) {
    const r = asRecord(rawSignals[i]);
    if (!r) continue;
    signals.push({
      id: String(r.id ?? `s_${i}`),
      type: String(r.type ?? "question"),
      content: String(r.content ?? ""),
      originEntry: String(r.origin_entry ?? ""),
      priority: normalizePriority(r.priority),
      status: normalizeSignalStatus(r.status),
      addressedBy: typeof r.addressed_by === "string" ? r.addressed_by : null,
      iterationCreated:
        typeof r.iteration_created === "number" ? r.iteration_created : 0,
    });
  }

  const documents: NormalizedDocument[] = [];
  for (let i = 0; i < rawDocs.length; i++) {
    const r = asRecord(rawDocs[i]);
    if (!r) continue;
    const sp = asRecord(r.structural_profile);
    const sectionsRead = asStrArray(r.sections_read);
    let sectionsUnread = asStrArray(r.sections_unread);
    if (sectionsUnread.length === 0 && Array.isArray(r.sections)) {
      const readSet = new Set(sectionsRead);
      sectionsUnread = asStrArray(r.sections).filter((s) => !readSet.has(s));
    }
    documents.push({
      id: String(r.id ?? `doc_${i}`),
      name: String(r.name ?? `document_${i}`),
      readStatus: normalizeReadStatus(r.read_status, sectionsRead, sectionsUnread),
      sectionsRead,
      sectionsUnread,
      keyEntities: sp ? asStrArray(sp.key_entities) : [],
      documentType: sp ? String(sp.document_type ?? "other") : "other",
    });
  }

  return {
    id: String(obj.id ?? fallbackId),
    format,
    task: String(obj.task_instruction ?? obj.task ?? "Untitled blackboard task"),
    iteration: typeof obj.iteration === "number" ? obj.iteration : 0,
    entries,
    signals,
    documents,
    tokensUsed:
      typeof obj.total_tokens_used === "number"
        ? obj.total_tokens_used
        : undefined,
    tokenBudget:
      typeof obj.token_budget === "number" ? obj.token_budget : undefined,
  };
}
