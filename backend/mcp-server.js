import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
  ListResourcesRequestSchema,
  ReadResourceRequestSchema,
  ListPromptsRequestSchema,
  GetPromptRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';
import config from '../config/index.js';
import { dsaService } from '../services/dsaService.js';
import { TOOL_REGISTRY, callTool } from '../core/toolRegistry.js';
import { query as pgQuery } from '../db/pool.js';
import { scrubSensitiveOutput } from '../prompts/guardrails.js';
import { logAgentAction } from '../core/utils/logger.js';
import { metricsService } from '../services/metricsService.js';

// Tools live in core/toolRegistry.js so the in-app Coach and MCP clients run the same code.
export const ALLOWED_MCP_TOOLS = Object.freeze(TOOL_REGISTRY.map((t) => t.name));
export const MCP_TOOL_SCHEMAS = Object.fromEntries(TOOL_REGISTRY.map((t) => [t.name, { input: t.input, output: t.output }]));

/** The tool list an MCP client sees. */
export function listMcpTools() {
  return TOOL_REGISTRY.map((t) => ({ name: t.name, description: t.description, inputSchema: t.jsonSchema }));
}

// Simple in-process sliding-window rate limiter for MCP calls
const mcpCallTimestamps = [];
function checkMcpRateLimit(maxPerMinute = 40) {
  const now = Date.now();
  while (mcpCallTimestamps.length && now - mcpCallTimestamps[0] > 60000) {
    mcpCallTimestamps.shift();
  }
  if (mcpCallTimestamps.length >= maxPerMinute) {
    throw new Error(`MCP rate limit exceeded (${maxPerMinute} calls/min).`);
  }
  mcpCallTimestamps.push(now);
}

async function persistMcpAudit({ traceId, tool, status, durationMs, inputPreview, outputPreview }) {
  logAgentAction({
    traceId,
    agent: 'MCP_Server',
    tool,
    input: inputPreview,
    output: outputPreview,
    durationMs,
    status,
  });
  try {
    await pgQuery(
      `INSERT INTO audit_logs (trace_id, actor, agent_or_tool, status, duration_ms, input_preview, output_preview)
       VALUES ($1, 'MCP_Server', $2, $3, $4, $5, $6)`,
      [traceId, tool, status, durationMs, inputPreview, outputPreview]
    );
  } catch {
    // Non-fatal when running standalone without Postgres
  }
}

export async function invokeMcpTool(name, args, service = dsaService, userId = config.mcpUserId || 'anonymous') {
  const traceId = `mcp-${Date.now()}`;
  const startTime = Date.now();
  metricsService.inc('mcpToolCalls');
  const audit = (status, inputPreview, outputPreview) =>
    persistMcpAudit({ traceId, tool: name, status, durationMs: Date.now() - startTime, inputPreview, outputPreview });
  const preview = (v) => JSON.stringify(v || {}).slice(0, 200);

  if (!ALLOWED_MCP_TOOLS.includes(name)) {
    await audit('FORBIDDEN', preview(args), 'FORBIDDEN_TOOL_REJECTED');
    return {
      isError: true,
      content: [{ type: 'text', text: `Tool '${name}' is not permitted by MCP Safety Policy.` }],
    };
  }

  try {
    checkMcpRateLimit();
    const { result, parsedArgs } = await callTool(name, args, { service, userId, traceId });
    const outputStr = scrubSensitiveOutput(JSON.stringify(result, null, 2));
    await audit('SUCCESS', preview(parsedArgs), outputStr.slice(0, 200));
    return { content: [{ type: 'text', text: outputStr }] };
  } catch (err) {
    if (err.code === 'BLOCKED_BY_GUARDRAIL') {
      await audit('BLOCKED', preview(err.parsedArgs), err.blockedReason);
      return { isError: true, content: [{ type: 'text', text: err.message }] };
    }
    await audit('ERROR', preview(args), String(err.message).slice(0, 200));
    return {
      isError: true,
      content: [{ type: 'text', text: `MCP Tool Error (${name}): ${err.message}` }],
    };
  }
}

export function createMcpServer(service = dsaService) {
  const server = new Server(
    { name: 'dsa-intelligence-mcp', version: '3.0.0' },
    { capabilities: { tools: {}, resources: {}, prompts: {} } }
  );

  server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: listMcpTools() }));

  server.setRequestHandler(CallToolRequestSchema, async (req) =>
    invokeMcpTool(req.params.name, req.params.arguments, service)
  );

  server.setRequestHandler(ListResourcesRequestSchema, async () => ({
    resources: [
      {
        uri: 'dsa://problems/catalog',
        name: 'DSA Seed Problem Catalog',
        description: 'Available curated problems, hints, and deterministic test suites',
        mimeType: 'application/json',
      },
    ],
  }));

  server.setRequestHandler(ReadResourceRequestSchema, async (req) => {
    if (req.params.uri === 'dsa://problems/catalog') {
      const problems = await service.searchProblems({ limit: 25 });
      return {
        contents: [{ uri: req.params.uri, mimeType: 'application/json', text: JSON.stringify(problems, null, 2) }],
      };
    }
    throw new Error(`Unknown MCP resource: ${req.params.uri}`);
  });

  server.setRequestHandler(ListPromptsRequestSchema, async () => ({
    prompts: [
      {
        name: 'dsa_solve_structured',
        description: 'Structured DSA problem-solving workflow template',
        arguments: [{ name: 'problem', required: true }, { name: 'language', required: false }],
      },
      {
        name: 'dsa_hint_tutor',
        description: 'Progressive hint-first educational tutoring prompt',
        arguments: [{ name: 'problem', required: true }],
      },
    ],
  }));

  server.setRequestHandler(GetPromptRequestSchema, async (req) => {
    const args = req.params.arguments || {};
    if (req.params.name === 'dsa_solve_structured') {
      return {
        messages: [
          {
            role: 'user',
            content: {
              type: 'text',
              text: `Analyze and solve in ${args.language || 'python'}: ${args.problem}. Include constraints, pattern recognition, complexity, edge cases, and grounded citations.`,
            },
          },
        ],
      };
    }
    if (req.params.name === 'dsa_hint_tutor') {
      return {
        messages: [
          {
            role: 'user',
            content: {
              type: 'text',
              text: `Guide me with progressive hints (do not spoil the full solution immediately) for: ${args.problem}`,
            },
          },
        ],
      };
    }
    throw new Error(`Unknown MCP prompt: ${req.params.name}`);
  });

  return server;
}

if (import.meta.url === `file://${process.argv[1]?.replace(/\\/g, '/')}` || process.argv[1]?.endsWith('mcp-server.js')) {
  const server = createMcpServer(dsaService);
  const transport = new StdioServerTransport();
  server
    .connect(transport)
    .then(() => {
      // Write startup notice to stderr so stdio JSON-RPC stream on stdout stays clean
      console.error('🚀 DSA Intelligence MCP Server v3.0 listening on stdio transport');
    })
    .catch((err) => {
      console.error('Fatal MCP Server error:', err);
      process.exit(1);
    });
}
