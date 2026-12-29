# SwarmLint

**Deterministic verification, consistency auditing, and `bb_write` patch generation for [IRYS Stateful Swarms](https://github.com/dl1683/irys-stateful-swarms) and `@iqidis/blackboard-mcp`.**

> *"In every near-miss, the raw information was in the blackboard. What's missing is the final verification step — the explicit cross-reference, the legal citation, the formal classification."* — `dl1683/irys-stateful-swarms` README

SwarmLint **is** that missing final verification step — packaged as a zero-dependency **TypeScript library**, **CI CLI**, **stdio MCP server**, and **browser-based Audit Studio** with zero LLM API calls required.

- **Live Web Studio:** https://dhruv-sharma07.github.io/swarmlint/
- **License:** MIT
- **Built for:** IRYS Presents Prove & Build (Challenge 02 — *Build & Contribute*, Built on Stateful Swarms)

---

## Architecture

```mermaid
flowchart LR
  A["Blackboard JSON<br/>(@iqidis/blackboard-mcp<br/>or irys-stateful-swarms)"] --> B["Dual-Schema Normalizer<br/>(src/normalize.ts)"]
  B --> C1["Entity Drift<br/>(suffix + stem + edit dist)"]
  B --> C2["Numeric & Undisclosed<br/>(SOFR / fees / balance cross-check)"]
  B --> C3["Threshold Proximity<br/>(49% -> 50% OFAC/control)"]
  B --> C4["Citation Anchors<br/>(UCC §9-324, §9-506(c), OFAC)"]
  B --> C5["Synthesis & Scope<br/>(dual nat, charter, blanket liens)"]
  B --> C6["Signal & Provenance<br/>(open critical, evidence quotes)"]
  C1 & C2 & C3 & C4 & C5 & C6 --> D["Readiness Gate (0-100)<br/>+ Findings & Evidence Diffs"]
  D --> E["CLI / CI Gate<br/>(dist/cli.js)"]
  D --> F["MCP Server<br/>(dist/mcp-server.js)"]
  D --> G["Web Studio<br/>(React + Vite)"]
  D --> H["bb_write Patch JSON<br/>+ Follow-up Prompt + MD Report"]
```

---

## Real Benchmark Results (Unmodified `dl1683/irys-stateful-swarms` Snapshots)

Audited locally in **< 400 ms per blackboard**, **zero API cost**:

| Benchmark Snapshot | Entries | SwarmLint Score | Gate | Findings | Notable Documented Near-Misses Surfaced |
|---|---:|---:|---|---:|---|
| `extract-transaction-entity-details` (80/85) | 520 | **83/100 (B)** | `BLOCK` | 7 | `Zenith Petrochemical Industries LLC` vs `Zenith Petrochem Industries LLC` (`C-067`), `Switzerland / France` un-classified dual nationality (`C-032`), missing `Haverford National Bank` charter (`C-001`), OFAC 50% authority reference, 5 open critical signals |
| `extract-lien-and-debt-information` (54/59) | 538 | **72/100 (C)** | `BLOCK` | 14 | `Pinnacle Industrial Solutions, Inc` vs `Pinnacle Industrial Solutions` (+2 variants incl. `Services`, `C-012`), PMSI missing `UCC §9-324(a)` (`C-018`), debtor-name search logic missing `UCC §9-506(c)` (`C-013`), undisclosed-vs-recorded figure cross-checks, 6 open critical signals |
| `compare-credit-agreement-to-commitment-letter` (40/40) | 2,400 | **70/100 (C)** | `BLOCK` | 12 | 6 open critical signals, 2 partially-read documents, 85% entries missing verbatim `source.evidence` quotes, unverified blanket-lien vs subsidiary scope |

> Note: Benchmark snapshots are unmodified copies from `dl1683/irys-stateful-swarms` (MIT). See [`samples/NOTICE.md`](samples/NOTICE.md).

---

## Quick Start

### 1. CLI (CI / Local Verification Gate)

```bash
npm install
npm run build
npm test

# Audit any @iqidis/blackboard-mcp or irys-stateful-swarms JSON
node dist/cli.js audit samples/entity_details_bb.json \
  --out report.json \
  --patch bb_patch.json \
  --markdown report.md \
  --prompt verify_prompt.md \
  --fail-on critical

# Compare two iterations for convergence and resolved findings
node dist/cli.js diff iter_5.json iter_12.json
```

### 2. Interactive Web Studio (100% Client-Side)

```bash
cd web
npm install
npm run dev
```

Or open the hosted build directly at **https://dhruv-sharma07.github.io/swarmlint/** — inspect the 3 bundled Harvey LAB benchmark blackboards or drag-and-drop any custom `.json` blackboard (processed locally in the browser; no data leaves your machine).

### 3. Pair With `@iqidis/blackboard-mcp` via MCP

Add SwarmLint alongside `@iqidis/blackboard-mcp` in `.mcp.json` (Claude Code / Codex / Antigravity):

```json
{
  "mcpServers": {
    "blackboard": {
      "type": "stdio",
      "command": "npx",
      "args": ["@iqidis/blackboard-mcp"]
    },
    "swarmlint": {
      "type": "stdio",
      "command": "node",
      "args": ["/absolute/path/to/swarmlint/dist/mcp-server.js"]
    }
  }
}
```

Tools exposed:
- `swarmlint_audit` (`file_path` or `blackboard_json`, `format`: `"markdown" | "json" | "prompt"`)
- `swarmlint_generate_patch` (outputs `swarmlint-bb-patch/v1` ready to feed into `bb_write`)

---

## What SwarmLint Checks

| Rule Category | Code | What It Catches |
|---|---|---|
| **Entity Consistency** | `entity_drift.*` | Legal suffix omissions (`Inc.`, `LLC`, `Co.`), stem/truncation drift (`Petrochem` vs `Petrochemical`), confusable entity names |
| **Numeric Integrity** | `numeric_conflict.*` | SOFR spread divergence, fee mismatches, and `"undisclosed"` claims contradicted by dollar figures in the same blackboard |
| **Threshold Proximity** | `threshold_proximity.*` | Stakes sitting just under legal/control triggers (e.g., `49%` vs `50%` OFAC / majority control) without aggregation analysis |
| **Citation Anchors** | `citation_gap.*` | Claims invoking PMSI, debtor-name search logic, OFAC 50% rule, or subordination without formal statutory/section references |
| **Synthesis & Scope** | `attribute_gap.*` | Slash-separated multi-country nationalities missing dual-nationality classification, bank charter gaps, parent vs subsidiary blanket-lien scope |
| **Signal & Provenance** | `hygiene.*` | Open critical/high signals, high-confidence entries missing `source.evidence` quotes, unread documents, unresolved contradictions |

---

## Dual-Schema Support

- **`@iqidis/blackboard-mcp` native schema:** `created_by: string`, `supports_entries`, `contradicts_entries`, `supersedes_entries`, `documents[].sections`
- **`irys-stateful-swarms` pipeline schema:** `task_instruction`, `created_by: { worker_id, iteration }`, `supports`, `contradicts`, `supersedes`, `documents[].structural_profile.key_entities`

---

## Project Structure

```text
src/
  types.ts              # Unified normalized schema & report types
  normalize.ts          # Dual-format blackboard normalizer
  rules/                # 6 independent, zero-dependency audit rulesets
  audit.ts              # Scoring engine, patch, markdown, prompt & diff generators
  cli.ts                # CLI entrypoint (`swarmlint audit` / `swarmlint diff`)
  mcp-server.ts         # Zero-dependency stdio MCP server
tests/audit.test.ts     # Vitest tests against real IRYS benchmark snapshots
samples/                # Real benchmark blackboards + MIT attribution
web/                    # React + Vite + Tailwind interactive Audit Studio
```

---

## Roadmap

- Optional bring-your-own-LLM semantic verification mode (e.g., IRYS Long-Context API / Gemini) to complement deterministic checks
- Automatic PR-ready patch application directly into `@iqidis/blackboard-mcp` SQLite/JSON storage
- Domain rule packs (SEC filings, clinical trials, RFC/architecture specs)
