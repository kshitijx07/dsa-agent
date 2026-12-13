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
import { z } from 'zod';
import { dsaService } from '../services/dsaService.js';
import { query as pgQuery } from '../db/pool.js';
import { sanitizeText } from './middleware/sanitizer.js';
import { evaluateInputGuardrail, scrubSensitiveOutput } from '../prompts/guardrails.js';
import { logAgentAction } from '../core/utils/logger.js';
import { metricsService } from '../services/metricsService.js';

export const ALLOWED_MCP_TOOLS = Object.freeze([
  'query_dsa_knowledge_base',
  'search_dsa_problems',
  'get_problem_context',
  'analyze_algorithm_complexity',
  'analyze_code',
  'generate_progressive_hints',
  'validate_solution',
]);

export const MCP_TOOL_SCHEMAS = {
  query_dsa_knowledge_base: {
    input: z.object({
      query: z.string().min(1).max(8000),
      topK: z.number().int().min(1).max(20).optional().default(5),
      mode: z.enum(['hybrid', 'dense', 'lexical']).optional().default('hybrid'),
    }),
    output: z.object({
      query: z.string(),
      mode: z.string(),
      matches: z.array(z.any()),
    }),
  },
  search_dsa_problems: {
    input: z.object({
      query: z.string().max(300).optional().default(''),
      difficulty: z.enum(['easy', 'medium', 'hard', '']).optional().default(''),
      topic: z.string().max(100).optional().default(''),
      limit: z.number().int().min(1).max(50).optional().default(10),
    }),
    output: z.object({
      problems: z.array(z.any()),
    }),
  },
  get_problem_context: {
    input: z.object({
      problemKey: z.string().min(1).max(120),
    }),
    output: z.object({
      problem: z.any(),
      relatedKnowledge: z.array(z.any()),
    }),
  },
  analyze_algorithm_complexity: {
    input: z.object({
      codeOrDescription: z.string().min(1).max(8000),
      language: z.enum(['cpp', 'java', 'python', 'javascript', 'agnostic']).optional().default('python'),
    }),
    output: z.object({
      language: z.string(),
      analysis: z.any(),
    }),
  },
  analyze_code: {
    input: z.object({
      code: z.string().min(1).max(12000),
      language: z.enum(['cpp', 'java', 'python', 'javascript']).optional().default('python'),
    }),
    output: z.object({
      language: z.string(),
      analysis: z.any(),
    }),
  },
  generate_progressive_hints: {
    input: z.object({
      problemStatement: z.string().max(4000).optional().default(''),
      problemKey: z.string().max(120).optional().nullable().default(null),
      hintLevel: z.number().int().min(1).max(3).optional().default(1),
      language: z.enum(['cpp', 'java', 'python', 'javascript']).optional().default('python'),
    }),
    output: z.object({
      hintLevel: z.number(),
      hints: z.array(z.string()),
    }),
  },
  validate_solution: {
    input: z.object({
      code: z.string().min(1).max(12000),
      language: z.enum(['cpp', 'java', 'python', 'javascript']),
      problemKey: z.string().max(120).optional().nullable().default(null),
      execute: z.boolean().optional().default(true),
    }),
    output: z.object({
      executed: z.boolean(),
      executionStatus: z.string(),
      language: z.string(),
    }),
  },
};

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

export async function invokeMcpTool(name, args, service = dsaService) {
  const traceId = `mcp-${Date.now()}`;
  const startTime = Date.now();
  metricsService.inc('mcpToolCalls');

  if (!ALLOWED_MCP_TOOLS.includes(name)) {
    await persistMcpAudit({
      traceId,
      tool: name,
      status: 'FORBIDDEN',
      durationMs: Date.now() - startTime,
      inputPreview: JSON.stringify(args || {}).slice(0, 200),
      outputPreview: 'FORBIDDEN_TOOL_REJECTED',
    });
    return {
      isError: true,
      content: [{ type: 'text', text: `Tool '${name}' is not permitted by MCP Safety Policy.` }],
    };
  }

  try {
    checkMcpRateLimit();
    const schemaSet = MCP_TOOL_SCHEMAS[name];
    const parsedArgs = schemaSet.input.parse(args || {});

    const textToInspect = [
      parsedArgs.query,
      parsedArgs.codeOrDescription,
      parsedArgs.code,
      parsedArgs.problemStatement,
    ]
      .filter(Boolean)
      .join('\n');
    const guard = evaluateInputGuardrail({
      query: textToInspect,
      submittedCode: parsedArgs.code || '',
    });
    if (!guard.allowed) {
      await persistMcpAudit({
        traceId,
        tool: name,
        status: 'BLOCKED',
        durationMs: Date.now() - startTime,
        inputPreview: JSON.stringify(parsedArgs).slice(0, 200),
        outputPreview: guard.blockedReason,
      });
      return {
        isError: true,
        content: [{ type: 'text', text: guard.safeMessage }],
      };
    }

    let result;
    if (name === 'query_dsa_knowledge_base') {
      result = await service.queryKnowledgeBase({
        query: sanitizeText(parsedArgs.query),
        topK: parsedArgs.topK,
        mode: parsedArgs.mode,
        traceId,
      });
    } else if (name === 'search_dsa_problems') {
      const problems = await service.searchProblems(parsedArgs);
      result = { problems };
    } else if (name === 'get_problem_context') {
      result = await service.getProblemContext({ problemKey: parsedArgs.problemKey });
    } else if (name === 'analyze_algorithm_complexity') {
      result = await service.analyzeCode({
        codeOrDescription: sanitizeText(parsedArgs.codeOrDescription),
        language: parsedArgs.language,
        traceId,
      });
    } else if (name === 'analyze_code') {
      result = await service.analyzeCode({
        codeOrDescription: sanitizeText(parsedArgs.code),
        language: parsedArgs.language,
        traceId,
      });
    } else if (name === 'generate_progressive_hints') {
      result = await service.generateProgressiveHints({
        problemStatement: sanitizeText(parsedArgs.problemStatement),
        problemKey: parsedArgs.problemKey,
        hintLevel: parsedArgs.hintLevel,
        language: parsedArgs.language,
        traceId,
      });
    } else if (name === 'validate_solution') {
      result = await service.validateSolution({
        code: parsedArgs.code,
        language: parsedArgs.language,
        problemKey: parsedArgs.problemKey,
        execute: parsedArgs.execute,
        traceId,
      });
    }

    schemaSet.output.passthrough().parse(result);

    const outputStr = scrubSensitiveOutput(JSON.stringify(result, null, 2));
    await persistMcpAudit({
      traceId,
      tool: name,
      status: 'SUCCESS',
      durationMs: Date.now() - startTime,
      inputPreview: JSON.stringify(parsedArgs).slice(0, 200),
      outputPreview: outputStr.slice(0, 200),
    });

    return {
      content: [{ type: 'text', text: outputStr }],
    };
  } catch (err) {
    await persistMcpAudit({
      traceId,
      tool: name,
      status: 'ERROR',
      durationMs: Date.now() - startTime,
      inputPreview: JSON.stringify(args || {}).slice(0, 200),
      outputPreview: err.message.slice(0, 200),
    });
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

  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: [
      {
        name: 'query_dsa_knowledge_base',
        description: 'Hybrid dense+lexical (pgvector + FTS + RRF) search against indexed DSA textbook, notes, and problem metadata.',
        inputSchema: {
          type: 'object',
          properties: {
            query: { type: 'string', description: 'DSA concept, algorithm, or problem query' },
            topK: { type: 'number', description: 'Number of chunks (1-20, default 5)' },
            mode: { type: 'string', enum: ['hybrid', 'dense', 'lexical'], description: 'Retrieval mode' },
          },
          required: ['query'],
        },
      },
      {
        name: 'search_dsa_problems',
        description: 'Search curated & imported DSA problems by keyword, difficulty, and topic.',
        inputSchema: {
          type: 'object',
          properties: {
            query: { type: 'string' },
            difficulty: { type: 'string', enum: ['easy', 'medium', 'hard'] },
            topic: { type: 'string' },
            limit: { type: 'number' },
          },
        },
      },
      {
        name: 'get_problem_context',
        description: 'Retrieve full problem statement, constraints, deterministic test cases, and related RAG knowledge chunks.',
        inputSchema: {
          type: 'object',
          properties: { problemKey: { type: 'string' } },
          required: ['problemKey'],
        },
      },
      {
        name: 'analyze_algorithm_complexity',
        description: 'Evaluate Big-O time/space complexity, edge cases, and optimization paths for an algorithm or snippet.',
        inputSchema: {
          type: 'object',
          properties: {
            codeOrDescription: { type: 'string' },
            language: { type: 'string', enum: ['cpp', 'java', 'python', 'javascript', 'agnostic'] },
          },
          required: ['codeOrDescription'],
        },
      },
      {
        name: 'analyze_code',
        description: 'Debug and analyze submitted code for logical bugs, edge cases, and complexity.',
        inputSchema: {
          type: 'object',
          properties: {
            code: { type: 'string' },
            language: { type: 'string', enum: ['cpp', 'java', 'python', 'javascript'] },
          },
          required: ['code'],
        },
      },
      {
        name: 'generate_progressive_hints',
        description: 'Return progressive hint-first guidance without revealing the full implementation.',
        inputSchema: {
          type: 'object',
          properties: {
            problemStatement: { type: 'string' },
            problemKey: { type: 'string' },
            hintLevel: { type: 'number', description: 'Hint tier 1..3' },
            language: { type: 'string', enum: ['cpp', 'java', 'python', 'javascript'] },
          },
        },
      },
      {
        name: 'validate_solution',
        description: 'Validate submitted code via isolated ephemeral Docker sandbox when enabled, or report static-only policy.',
        inputSchema: {
          type: 'object',
          properties: {
            code: { type: 'string' },
            language: { type: 'string', enum: ['cpp', 'java', 'python', 'javascript'] },
            problemKey: { type: 'string' },
            execute: { type: 'boolean' },
          },
          required: ['code', 'language'],
        },
      },
    ],
  }));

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
