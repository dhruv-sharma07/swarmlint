#!/usr/bin/env node
import { readFileSync, writeFileSync } from "node:fs";
import { basename } from "node:path";
import {
  auditBlackboard,
  diffSnapshots,
  formatMarkdownReport,
  generateBbPatch,
  generateVerificationPrompt,
  TOOL_VERSION,
} from "./audit.js";
import type { Severity } from "./types.js";

const SEV_RANK: Record<Severity, number> = {
  low: 1,
  medium: 2,
  high: 3,
  critical: 4,
};

function getFlag(args: string[], flag: string): string | undefined {
  const idx = args.indexOf(flag);
  if (idx >= 0 && idx + 1 < args.length) return args[idx + 1];
  return undefined;
}

function loadJson(filePath: string): unknown {
  const text = readFileSync(filePath, "utf8");
  return JSON.parse(text);
}

function printHelp(): void {
  console.log(`
SwarmLint v${TOOL_VERSION} — Verification & Audit Layer for Stateful Swarm Blackboards

Usage:
  swarmlint audit <blackboard.json> [options]
    --out <report.json>        Write full JSON audit report
    --patch <bb_patch.json>    Write @iqidis/blackboard-mcp bb_write patch JSON
    --markdown <report.md>     Write executive Markdown report
    --prompt <verify.md>       Write follow-up verification worker prompt
    --fail-on <severity>       Exit code 1 if findings >= severity (low|medium|high|critical)

  swarmlint diff <before.json> <after.json>
    Compare two blackboard snapshots and show convergence / finding deltas.
`);
}

function main(): void {
  const args = process.argv.slice(2);
  const cmd = args[0];

  if (!cmd || cmd === "--help" || cmd === "-h") {
    printHelp();
    process.exit(0);
  }

  if (cmd === "audit") {
    const file = args[1];
    if (!file) {
      console.error("Error: missing <blackboard.json> path.");
      printHelp();
      process.exit(2);
    }

    const raw = loadJson(file);
    const id = basename(file, ".json");
    const report = auditBlackboard(raw, id);

    const outJson = getFlag(args, "--out");
    const outPatch = getFlag(args, "--patch");
    const outMd = getFlag(args, "--markdown");
    const outPrompt = getFlag(args, "--prompt");
    const failOn = getFlag(args, "--fail-on") as Severity | undefined;

    if (outJson) writeFileSync(outJson, JSON.stringify(report, null, 2), "utf8");
    if (outPatch) {
      const patch = generateBbPatch(report);
      writeFileSync(outPatch, JSON.stringify(patch, null, 2), "utf8");
    }
    if (outMd) writeFileSync(outMd, formatMarkdownReport(report), "utf8");
    if (outPrompt) writeFileSync(outPrompt, generateVerificationPrompt(report), "utf8");

    console.log(`\nSwarmLint v${TOOL_VERSION} — ${report.blackboard.id} (${report.blackboard.format})`);
    console.log(
      `Readiness: ${report.readinessScore}/100 (Grade ${report.grade}) | Gate: ${report.gateStatus}`
    );
    console.log(
      `Entries: ${report.blackboard.activeEntries}/${report.blackboard.totalEntries} | Signals open: ${report.blackboard.openSignals} (critical: ${report.blackboard.criticalSignals}) | Docs fully read: ${report.blackboard.fullyReadDocuments}/${report.blackboard.totalDocuments}`
    );
    console.log(
      `Findings: ${report.summaryCounts.total} (critical: ${report.summaryCounts.critical}, high: ${report.summaryCounts.high}, medium: ${report.summaryCounts.medium}, low: ${report.summaryCounts.low})\n`
    );

    for (const f of report.findings) {
      const tag = `[${f.severity.toUpperCase()}]`.padEnd(10);
      console.log(`  ${tag} ${f.id}  ${f.title}`);
    }

    if (outJson) console.log(`\nWrote report JSON  -> ${outJson}`);
    if (outPatch) console.log(`Wrote bb_write patch -> ${outPatch}`);
    if (outMd) console.log(`Wrote markdown     -> ${outMd}`);
    if (outPrompt) console.log(`Wrote prompt pack  -> ${outPrompt}`);

    if (failOn && failOn in SEV_RANK) {
      const threshold = SEV_RANK[failOn];
      const breached = report.findings.some((f) => SEV_RANK[f.severity] >= threshold);
      if (breached) {
        console.error(`\nGate failed: found findings at or above severity "${failOn}".`);
        process.exit(1);
      }
    }
    process.exit(0);
  }

  if (cmd === "diff") {
    const beforePath = args[1];
    const afterPath = args[2];
    if (!beforePath || !afterPath) {
      console.error("Error: usage is swarmlint diff <before.json> <after.json>");
      process.exit(2);
    }
    const before = auditBlackboard(loadJson(beforePath), basename(beforePath, ".json"));
    const after = auditBlackboard(loadJson(afterPath), basename(afterPath, ".json"));
    const d = diffSnapshots(before, after);
    console.log(JSON.stringify(d, null, 2));
    process.exit(0);
  }

  console.error(`Unknown command: ${cmd}`);
  printHelp();
  process.exit(2);
}

main();
