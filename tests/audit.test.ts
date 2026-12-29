import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  auditBlackboard,
  diffSnapshots,
  formatMarkdownReport,
  generateBbPatch,
  generateVerificationPrompt,
} from "../src/index.js";

function loadSample(name: string): unknown {
  return JSON.parse(
    readFileSync(resolve(process.cwd(), "samples", name), "utf8")
  );
}

describe("SwarmLint on real IRYS Stateful Swarms benchmarks", () => {
  it("audits extract-transaction-entity-details and catches documented near-misses", () => {
    const report = auditBlackboard(
      loadSample("entity_details_bb.json"),
      "extract-transaction-entity-details"
    );

    expect(report.blackboard.format).toBe("stateful-swarms");
    expect(report.blackboard.totalEntries).toBe(520);
    expect(report.findings.length).toBeGreaterThan(0);

    // Must flag Zenith Petrochem vs Zenith Petrochemical discrepancy
    const hasZenithDrift = report.findings.some(
      (f) =>
        f.category === "entity_drift" &&
        f.title.toLowerCase().includes("zenith petrochem")
    );
    expect(hasZenithDrift).toBe(true);

    // Must flag implicit dual nationality ("Switzerland / France")
    const hasDualNat = report.findings.some(
      (f) => f.ruleId === "attribute_gap.dual_nationality"
    );
    expect(hasDualNat).toBe(true);

    // Must flag bank charter gap for Haverford National Bank
    const hasBankCharter = report.findings.some(
      (f) =>
        f.ruleId === "attribute_gap.bank_charter" &&
        f.title.includes("Haverford National Bank")
    );
    expect(hasBankCharter).toBe(true);

    const patch = generateBbPatch(report);
    expect(patch.schema).toBe("swarmlint-bb-patch/v1");
    expect(patch.entries.length).toBe(report.findings.length);
  });

  it("audits extract-lien-and-debt-information and catches UCC/PMSI/debtor-name gaps", () => {
    const report = auditBlackboard(
      loadSample("lien_and_debt_bb.json"),
      "extract-lien-and-debt-information"
    );

    expect(report.blackboard.format).toBe("stateful-swarms");
    expect(report.blackboard.totalEntries).toBe(538);

    // Must flag Pinnacle Industrial Solutions vs Inc. suffix discrepancy
    const hasPinnacleDrift = report.findings.some(
      (f) =>
        f.category === "entity_drift" &&
        f.title.toLowerCase().includes("pinnacle industrial solutions")
    );
    expect(hasPinnacleDrift).toBe(true);

    // Must flag PMSI missing UCC §9-324 citation
    const hasPmsiCitation = report.findings.some(
      (f) => f.ruleId === "citation_gap.pmsi_ucc_9_324"
    );
    expect(hasPmsiCitation).toBe(true);

    // Must flag search logic / debtor name error missing UCC §9-506(c)
    const has506Citation = report.findings.some(
      (f) => f.ruleId === "citation_gap.debtor_name_ucc_9_506"
    );
    expect(has506Citation).toBe(true);

    const md = formatMarkdownReport(report);
    expect(md).toContain("SwarmLint Audit Report");
    const prompt = generateVerificationPrompt(report);
    expect(prompt).toContain("Verification Pass Prompt");
  });

  it("audits compare-credit-agreement-to-commitment-letter (2,400 entries)", () => {
    const report = auditBlackboard(
      loadSample("credit_agreement_bb.json"),
      "compare-credit-agreement-to-commitment-letter"
    );
    expect(report.blackboard.totalEntries).toBe(2400);
    expect(report.readinessScore).toBeGreaterThanOrEqual(0);
    expect(report.readinessScore).toBeLessThanOrEqual(100);
  });

  it("supports @iqidis/blackboard-mcp native schema and snapshot diffing", () => {
    const mcpBefore = {
      id: "mcp-demo",
      task: "Sanctions & lien screening",
      iteration: 1,
      entries: [
        {
          id: "e1",
          type: "observation",
          label: "Stake",
          content: "Orion Holdco holds 49% of Alpha Chem LLC, flagged under OFAC review.",
          source: { document: "kyc.pdf", section: "Sec 2", evidence: "49% equity" },
          confidence: 0.92,
          status: "active",
          tags: [],
          created_by: "worker-1",
          iteration: 1,
          opens_questions: [],
          supports_entries: [],
          contradicts_entries: [],
          supersedes_entries: [],
          addresses_signals: [],
        },
        {
          id: "e2",
          type: "observation",
          label: "Invoice entity",
          content: "Invoice names Alpha Chemical LLC as beneficiary.",
          source: { document: "invoice.pdf", section: "Header", evidence: "Alpha Chemical LLC" },
          confidence: 0.95,
          status: "active",
          tags: [],
          created_by: "worker-2",
          iteration: 1,
          opens_questions: [],
          supports_entries: [],
          contradicts_entries: [],
          supersedes_entries: [],
          addresses_signals: [],
        },
      ],
      signals: [],
      documents: [
        {
          id: "d1",
          name: "kyc.pdf",
          text: "",
          sections: ["Sec 1", "Sec 2"],
          sections_read: ["Sec 2"],
          read_status: "partially_read",
        },
      ],
    };

    const mcpAfter = structuredClone(mcpBefore);
    mcpAfter.iteration = 2;
    mcpAfter.documents[0].read_status = "fully_read";
    mcpAfter.documents[0].sections_read = ["Sec 1", "Sec 2"];
    mcpAfter.entries.push({
      id: "e3",
      type: "analysis",
      label: "OFAC Aggregation",
      content:
        "Under the OFAC 50% rule aggregation principle, an additional 1% held by another blocked person aggregates with 49% to trigger automatic blocking.",
      source: { document: "kyc.pdf", section: "Sec 2", evidence: "OFAC 50% rule" },
      confidence: 0.95,
      status: "active",
      tags: [],
      created_by: "verifier",
      iteration: 2,
      opens_questions: [],
      supports_entries: ["e1"],
      contradicts_entries: [],
      supersedes_entries: [],
      addresses_signals: [],
    });

    const beforeRep = auditBlackboard(mcpBefore, "mcp-demo");
    const afterRep = auditBlackboard(mcpAfter, "mcp-demo");
    const diff = diffSnapshots(beforeRep, afterRep);

    expect(beforeRep.blackboard.format).toBe("blackboard-mcp");
    expect(
      beforeRep.findings.some((f) => f.ruleId === "threshold_proximity.ofac_50_aggregation")
    ).toBe(true);
    expect(diff.resolvedFindingRules).toContain(
      "threshold_proximity.ofac_50_aggregation"
    );
    expect(diff.scoreDelta).toBeGreaterThan(0);
  });
});
