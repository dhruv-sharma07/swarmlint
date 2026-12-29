#!/usr/bin/env node
/**
 * Zero-dependency stdio MCP server exposing SwarmLint tools so Claude Code,
 * Codex CLI, or Antigravity can pair `@iqidis/blackboard-mcp` with SwarmLint
 * in one multi-agent verification loop.
 */
import { readFileSync } from "node:fs";
import { createInterface } from "node:readline";
import {
  auditBlackboard,
  formatMarkdownReport,
  generateBbPatch,
  generateVerificationPrompt,
  TOOL_VERSION,
} from "./audit.js";

interface RpcRequest {
  jsonrpc: "2.0";
  id?: number | string | null;
  method: string;
  params?: Record<string, unknown>;
}

const TOOLS = [
  {
    name: "swarmlint_audit",
    description:
      "Audit an IRYS Stateful Swarms or @iqidis/blackboard-mcp JSON blackboard for entity variant drift, numeric conflicts, threshold proximity, missing statutory citations, synthesis gaps, and provenance hygiene.",
    inputSchema: {
      type: "object",
      properties: {
        file_path: {
          type: "string",
          description: "Absolute or relative path to the blackboard JSON file.",
        },
        blackboard_json: {
          type: "string",
          description: "Optional raw JSON string of the blackboard (if file_path is omitted).",
        },
        format: {
          type: "string",
          enum: ["json", "markdown", "prompt"],
          description: "Output format (default: markdown).",
        },
      },
    },
  },
  {
    name: "swarmlint_generate_patch",
    description:
      "Generate a ready-to-ingest @iqidis/blackboard-mcp bb_write patch (gap/analysis entries + follow-up signals) addressing findings in a blackboard JSON.",
    inputSchema: {
      type: "object",
      properties: {
        file_path: {
          type: "string",
          description: "Path to the blackboard JSON file.",
        },
        blackboard_json: {
          type: "string",
          description: "Optional raw JSON string of the blackboard.",
        },
      },
    },
  },
];

function send(msg: unknown): void {
  process.stdout.write(JSON.stringify(msg) + "\n");
}

function loadBlackboardFromArgs(args: Record<string, unknown>): {
  raw: unknown;
  id: string;
} {
  if (typeof args.file_path === "string" && args.file_path.trim()) {
    const content = readFileSync(args.file_path, "utf8");
    return { raw: JSON.parse(content), id: args.file_path };
  }
  if (typeof args.blackboard_json === "string" && args.blackboard_json.trim()) {
    return { raw: JSON.parse(args.blackboard_json), id: "inline-blackboard" };
  }
  throw new Error("Provide either file_path or blackboard_json.");
}

function handleRequest(req: RpcRequest): void {
  if (req.method === "initialize") {
    send({
      jsonrpc: "2.0",
      id: req.id ?? null,
      result: {
        protocolVersion: "2024-11-05",
        capabilities: { tools: {} },
        serverInfo: { name: "swarmlint-mcp", version: TOOL_VERSION },
      },
    });
    return;
  }

  if (req.method === "notifications/initialized") {
    return;
  }

  if (req.method === "tools/list") {
    send({
      jsonrpc: "2.0",
      id: req.id ?? null,
      result: { tools: TOOLS },
    });
    return;
  }

  if (req.method === "tools/call") {
    const name = String(req.params?.name ?? "");
    const args = (req.params?.arguments ?? {}) as Record<string, unknown>;
    try {
      const { raw, id } = loadBlackboardFromArgs(args);
      const report = auditBlackboard(raw, id);

      if (name === "swarmlint_audit") {
        const fmt = String(args.format ?? "markdown");
        const text =
          fmt === "json"
            ? JSON.stringify(report, null, 2)
            : fmt === "prompt"
              ? generateVerificationPrompt(report)
              : formatMarkdownReport(report);
        send({
          jsonrpc: "2.0",
          id: req.id ?? null,
          result: { content: [{ type: "text", text }] },
        });
        return;
      }

      if (name === "swarmlint_generate_patch") {
        const patch = generateBbPatch(report);
        send({
          jsonrpc: "2.0",
          id: req.id ?? null,
          result: {
            content: [{ type: "text", text: JSON.stringify(patch, null, 2) }],
          },
        });
        return;
      }

      send({
        jsonrpc: "2.0",
        id: req.id ?? null,
        error: { code: -32601, message: `Unknown tool: ${name}` },
      });
    } catch (err) {
      send({
        jsonrpc: "2.0",
        id: req.id ?? null,
        result: {
          isError: true,
          content: [
            {
              type: "text",
              text: err instanceof Error ? err.message : String(err),
            },
          ],
        },
      });
    }
    return;
  }

  if (req.id !== undefined) {
    send({
      jsonrpc: "2.0",
      id: req.id,
      error: { code: -32601, message: `Unsupported method: ${req.method}` },
    });
  }
}

const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });
rl.on("line", (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  try {
    handleRequest(JSON.parse(trimmed) as RpcRequest);
  } catch (err) {
    send({
      jsonrpc: "2.0",
      id: null,
      error: {
        code: -32700,
        message: err instanceof Error ? err.message : "Parse error",
      },
    });
  }
});
