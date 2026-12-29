import type { AuditFinding, NormalizedBlackboard } from "../types.js";

export function detectHygieneIssues(bb: NormalizedBlackboard): AuditFinding[] {
  const findings: AuditFinding[] = [];
  let seq = 1;

  // 1. Open critical signals
  const openCritical = bb.signals.filter(
    (s) => s.status === "open" && s.priority === "critical"
  );
  if (openCritical.length > 0) {
    findings.push({
      id: `HYG-${String(seq++).padStart(3, "0")}`,
      category: "hygiene",
      severity: "critical",
      title: `${openCritical.length} Critical Signal(s) Still Open`,
      summary: `Convergence gate risk: ${openCritical.length} critical-priority signal(s) remain unaddressed at iteration ${bb.iteration}.`,
      recommendation:
        "Resolve or explicitly supersede every critical open signal before finalizing synthesis.",
      confidence: 1.0,
      ruleId: "hygiene.open_critical_signals",
      evidence: openCritical.slice(0, 4).map((s) => ({
        entryId: s.originEntry || undefined,
        snippet: `[${s.id}] ${s.content.slice(0, 200)}`,
        highlight: s.id,
      })),
      entryIds: openCritical.slice(0, 6).map((s) => s.originEntry).filter(Boolean),
      documents: [],
      patchEntry: {
        type: "gap",
        label: `Resolve ${openCritical.length} open critical signals`,
        content: `Unresolved critical signals at iteration ${bb.iteration}: ${openCritical
          .slice(0, 5)
          .map((s) => s.id)
          .join(", ")}.`,
        confidence: 1.0,
        tags: ["swarmlint", "hygiene", "critical-signals"],
        supports_entries: [],
        opens_questions: openCritical.slice(0, 3).map((s) => s.content.slice(0, 180)),
      },
    });
  }

  // 2. High-confidence entries missing evidence quote
  const unquotedHigh = bb.entries.filter(
    (e) =>
      e.status === "active" &&
      e.confidence >= 0.85 &&
      (e.type === "observation" || e.type === "analysis") &&
      (!e.source || !e.source.document || !e.source.evidence.trim())
  );
  if (unquotedHigh.length > 0) {
    const ratio = unquotedHigh.length / Math.max(1, bb.entries.length);
    if (ratio >= 0.1) {
      const sample = unquotedHigh.slice(0, 4);
      findings.push({
        id: `HYG-${String(seq++).padStart(3, "0")}`,
        category: "hygiene",
        severity: ratio >= 0.5 ? "high" : "medium",
        title: `${unquotedHigh.length} High-Confidence Entries Missing Evidence Quotes (${Math.round(ratio * 100)}%)`,
        summary: `${unquotedHigh.length} active observation/analysis entries have confidence >= 0.85 but lack a verbatim source.evidence quote (or source.document), lowering auditability.`,
        recommendation:
          "Enforce a provenance rule requiring verbatim source.evidence quotes for any observation or analysis assigned confidence >= 0.85.",
        confidence: 1.0,
        ruleId: "hygiene.missing_evidence_quotes",
        evidence: sample.map((e) => ({
          entryId: e.id,
          document: e.source?.document || "(missing document)",
          snippet: e.content.slice(0, 200),
          highlight: `conf=${e.confidence.toFixed(2)}`,
        })),
        entryIds: sample.map((e) => e.id),
        documents: [
          ...new Set(sample.map((e) => e.source?.document).filter(Boolean) as string[]),
        ],
        patchEntry: {
          type: "gap",
          label: `Backfill source quotes for ${unquotedHigh.length} entries`,
          content: `${unquotedHigh.length} high-confidence (>=0.85) active entries lack verbatim source.evidence quotes. Attach exact quotes to ensure auditable grounding.`,
          confidence: 0.95,
          tags: ["swarmlint", "hygiene", "provenance"],
          supports_entries: sample.map((e) => e.id),
          opens_questions: [
            "Can workers backfill exact source.evidence quotes for unquoted high-confidence entries?",
          ],
        },
      });
    }
  }

  // 3. Unread / partially read documents
  const unreadDocs = bb.documents.filter((d) => d.readStatus !== "fully_read");
  if (unreadDocs.length > 0) {
    findings.push({
      id: `HYG-${String(seq++).padStart(3, "0")}`,
      category: "hygiene",
      severity: unreadDocs.some((d) => d.readStatus === "unread") ? "high" : "medium",
      title: `${unreadDocs.length} Source Document(s) Not Fully Read`,
      summary: `${unreadDocs.map((d) => `${d.name} (${d.readStatus})`).slice(0, 4).join(", ")} still have unread content.`,
      recommendation:
        "Dispatch extraction workers to cover remaining unread sections before closing the blackboard.",
      confidence: 1.0,
      ruleId: "hygiene.unread_documents",
      evidence: unreadDocs.slice(0, 4).map((d) => ({
        document: d.name,
        snippet: `Status: ${d.readStatus} | Unread sections: ${d.sectionsUnread.length}`,
        highlight: d.readStatus,
      })),
      entryIds: [],
      documents: unreadDocs.map((d) => d.name),
      patchEntry: {
        type: "gap",
        label: `Finish reading ${unreadDocs.length} document(s)`,
        content: `Incomplete document coverage: ${unreadDocs.map((d) => d.name).join(", ")}.`,
        confidence: 1.0,
        tags: ["swarmlint", "hygiene", "doc-coverage"],
        supports_entries: [],
        opens_questions: unreadDocs
          .slice(0, 3)
          .map((d) => `What facts remain in unread sections of ${d.name}?`),
      },
    });
  }

  // 4. Open medium/high signals backlog
  const openHigh = bb.signals.filter(
    (s) => s.status === "open" && s.priority === "high"
  );
  if (openHigh.length >= 5) {
    findings.push({
      id: `HYG-${String(seq++).padStart(3, "0")}`,
      category: "hygiene",
      severity: "medium",
      title: `${openHigh.length} High-Priority Signals Unaddressed`,
      summary: `${openHigh.length} high-priority questions/gaps remain open at iteration ${bb.iteration}.`,
      recommendation:
        "Triage remaining high-priority signals — either address them with grounded entries or mark stale ones expired.",
      confidence: 1.0,
      ruleId: "hygiene.open_high_signals",
      evidence: openHigh.slice(0, 4).map((s) => ({
        entryId: s.originEntry || undefined,
        snippet: `[${s.id}] ${s.content.slice(0, 200)}`,
        highlight: s.id,
      })),
      entryIds: openHigh.slice(0, 6).map((s) => s.originEntry).filter(Boolean),
      documents: [],
      patchEntry: {
        type: "gap",
        label: `Triage ${openHigh.length} high-priority open signals`,
        content: `High-priority open signals remaining: ${openHigh.slice(0, 6).map((s) => s.id).join(", ")}.`,
        confidence: 0.95,
        tags: ["swarmlint", "hygiene", "open-signals"],
        supports_entries: [],
        opens_questions: openHigh.slice(0, 2).map((s) => s.content.slice(0, 180)),
      },
    });
  }

  // 5. Disputed / unresolved contradiction links
  const contradicted = bb.entries.filter(
    (e) => e.status === "active" && e.contradicts.length > 0
  );
  const contradictionSignals = bb.signals.filter(
    (s) => s.type === "contradiction_resolution" && s.status === "open"
  );
  if (contradictionSignals.length > 0) {
    findings.push({
      id: `HYG-${String(seq++).padStart(3, "0")}`,
      category: "hygiene",
      severity: "high",
      title: `${contradictionSignals.length} Unresolved Contradiction Signal(s)`,
      summary: `${contradicted.length} entries declare explicit contradiction links and ${contradictionSignals.length} contradiction_resolution signal(s) remain open.`,
      recommendation:
        "Resolve contradictory entries via superseding synthesis or source-hierarchy arbitration.",
      confidence: 1.0,
      ruleId: "hygiene.unresolved_contradictions",
      evidence: contradictionSignals.slice(0, 4).map((s) => ({
        entryId: s.originEntry || undefined,
        snippet: `[${s.id}] ${s.content.slice(0, 200)}`,
        highlight: s.id,
      })),
      entryIds: contradicted.slice(0, 6).map((e) => e.id),
      documents: [],
      patchEntry: {
        type: "gap",
        label: `Resolve ${contradictionSignals.length} contradiction signal(s)`,
        content: `Open contradiction resolution signals: ${contradictionSignals.map((s) => s.id).join(", ")}.`,
        confidence: 1.0,
        tags: ["swarmlint", "hygiene", "contradiction"],
        supports_entries: contradicted.slice(0, 4).map((e) => e.id),
        opens_questions: contradictionSignals.slice(0, 2).map((s) => s.content.slice(0, 180)),
      },
    });
  }

  return findings;
}
