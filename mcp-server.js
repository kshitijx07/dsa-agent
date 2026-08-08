import * as dotenv from 'dotenv';
dotenv.config();
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import { Pinecone } from '@pinecone-database/pinecone';
import { GoogleGenAI } from "@google/genai";
import { Embeddings } from '@langchain/core/embeddings';

const GEMINI_MODEL = process.env.GEMINI_MODEL || "gemini-2.5-flash";
const EMBEDDING_MODEL = process.env.GEMINI_EMBEDDING_MODEL || "gemini-embedding-001";
const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

// Custom Embeddings class to output 768-dimension vectors for MCP tool
class Gemini768Embeddings extends Embeddings {
  constructor(fields) {
    super(fields);
    this.ai = new GoogleGenAI({ apiKey: fields.apiKey });
    this.model = fields.modelName || 'gemini-embedding-001';
  }

  async embedQuery(text) {
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        const res = await this.ai.models.embedContent({
          model: this.model,
          contents: text,
          config: { outputDimensionality: 768 }
        });
        if (res.embeddings?.[0]?.values) {
          return res.embeddings[0].values;
        }
      } catch (err) {
        if (attempt === 3) throw err;
        await new Promise(r => setTimeout(r, 1000 * attempt));
      }
    }
  }

  async embedDocuments(texts) {
    const results = [];
    for (const text of texts) {
      const vec = await this.embedQuery(text);
      results.push(vec);
    }
    return results;
  }
}

// Instantiate MCP Server
const server = new Server(
  {
    name: "dsa-pinecone-rag-mcp",
    version: "2.0.0",
  },
  {
    capabilities: {
      tools: {},
    },
  }
);

// Register MCP Tools List
server.setRequestHandler(ListToolsRequestSchema, async () => {
  return {
    tools: [
      {
        name: "query_dsa_knowledge_base",
        description: "Perform semantic vector similarity search against the DSA PDF knowledge base stored in Pinecone.",
        inputSchema: {
          type: "object",
          properties: {
            query: {
              type: "string",
              description: "The Data Structures & Algorithms topic, question, or problem to search for.",
            },
            topK: {
              type: "number",
              description: "Number of relevant document chunks to retrieve (default 5).",
            },
          },
          required: ["query"],
        },
      },
      {
        name: "analyze_algorithm_complexity",
        description: "Analyze code or an algorithm to determine its Time Complexity, Space Complexity, Edge Cases, and Optimal Approaches.",
        inputSchema: {
          type: "object",
          properties: {
            codeOrDescription: {
              type: "string",
              description: "The code snippet or algorithm description to analyze.",
            },
          },
          required: ["codeOrDescription"],
        },
      },
    ],
  };
});

// Handle Tool Call Execution
server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args } = request.params;

  if (name === "query_dsa_knowledge_base") {
    const { query, topK = 5 } = args;
    try {
      const embeddings = new Gemini768Embeddings({
        apiKey: process.env.GEMINI_API_KEY,
        modelName: EMBEDDING_MODEL,
      });

      const queryVector = await embeddings.embedQuery(query);
      const pinecone = new Pinecone({ apiKey: process.env.PINECONE_API_KEY });
      const pineconeIndex = pinecone.Index(process.env.PINECONE_INDEX_NAME);

      const searchResults = await pineconeIndex.query({
        topK: Number(topK),
        vector: queryVector,
        includeMetadata: true,
      });

      const matches = (searchResults.matches || []).map((m, idx) => ({
        rank: idx + 1,
        score: m.score,
        content: m.metadata?.text || "",
      }));

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(matches, null, 2),
          },
        ],
      };
    } catch (err) {
      return {
        isError: true,
        content: [{ type: "text", text: `MCP Tool Error querying Pinecone: ${err.message}` }],
      };
    }
  }

  if (name === "analyze_algorithm_complexity") {
    const { codeOrDescription } = args;
    try {
      const response = await ai.models.generateContent({
        model: GEMINI_MODEL,
        contents: [
          {
            role: "user",
            parts: [{ text: `Analyze this algorithm/code:\n\n${codeOrDescription}` }]
          }
        ],
        config: {
          systemInstruction: `You are a Senior Algorithm & Complexity Engineer. Provide a structured evaluation containing:
1. Time Complexity: Big-O notation with detailed breakdown.
2. Space Complexity: Auxiliary memory analysis.
3. Edge Cases: Common edge cases to watch out for.
4. Optimization Tips: Potential improvements or alternative data structures.`,
        },
      });

      return {
        content: [
          {
            type: "text",
            text: response.text || "Could not generate analysis.",
          },
        ],
      };
    } catch (err) {
      return {
        isError: true,
        content: [{ type: "text", text: `MCP Tool Error analyzing complexity: ${err.message}` }],
      };
    }
  }

  throw new Error(`Tool not found: ${name}`);
});

// Start MCP Server on Stdio Transport
async function runMcpServer() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.log("🚀 DSA Pinecone RAG MCP Server running on stdio transport!");
}

runMcpServer().catch((err) => {
  console.error("Fatal error starting MCP Server:", err);
  process.exit(1);
});
