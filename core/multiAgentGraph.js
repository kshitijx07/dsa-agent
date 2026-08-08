import * as dotenv from 'dotenv';
dotenv.config();
import { Annotation, StateGraph, START, END } from "@langchain/langgraph";
import { Embeddings } from '@langchain/core/embeddings';
import { Pinecone } from '@pinecone-database/pinecone';
import { GoogleGenAI } from "@google/genai";
import { sanitizeText } from '../backend/middleware/sanitizer.js';
import { logAgentAction } from './utils/logger.js';

const EMBEDDING_MODEL = process.env.GEMINI_EMBEDDING_MODEL || "gemini-embedding-001";
const MAX_TOKEN_BUDGET = 8000;

// Support multi-key rotation to bypass 15 RPM free tier limits
const apiKeys = (process.env.GEMINI_API_KEY || "").split(",").map(k => k.trim()).filter(Boolean);
let currentKeyIndex = 0;

function getGoogleGenAIClient() {
  const key = apiKeys[currentKeyIndex % apiKeys.length] || process.env.GEMINI_API_KEY;
  return new GoogleGenAI({ apiKey: key });
}

function rotateApiKey() {
  if (apiKeys.length > 1) {
    currentKeyIndex = (currentKeyIndex + 1) % apiKeys.length;
    console.log(`🔄 Rotated Gemini API key to index ${currentKeyIndex}`);
  }
}

// Custom Embeddings class to output 768-dimension vectors with retries
class Gemini768Embeddings extends Embeddings {
  constructor(fields) {
    super(fields);
    this.model = fields.modelName || 'gemini-embedding-001';
  }

  async _embedWithRetry(text, retries = 3) {
    for (let attempt = 1; attempt <= retries; attempt++) {
      try {
        const ai = getGoogleGenAIClient();
        const res = await ai.models.embedContent({
          model: this.model,
          contents: text,
          config: { outputDimensionality: 768 }
        });
        if (res.embeddings?.[0]?.values) {
          return res.embeddings[0].values;
        }
      } catch (err) {
        rotateApiKey();
        if (attempt === retries) throw err;
        await new Promise(r => setTimeout(r, 500 * attempt));
      }
    }
  }

  async embedQuery(text) {
    return await this._embedWithRetry(text);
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

// 1. Define Multi-Agent Swarm State Schema with Token & Trace Tracking
export const SwarmState = Annotation.Root({
  userQuery: Annotation({ reducer: (x, y) => (y ?? x), default: () => "" }),
  history: Annotation({ reducer: (x, y) => (y ?? x), default: () => [] }),
  nextRoute: Annotation({ reducer: (x, y) => (y ?? x), default: () => "RETRIEVE" }),
  retrievedContext: Annotation({ reducer: (x, y) => (y ?? x), default: () => "" }),
  codeAnalysis: Annotation({ reducer: (x, y) => (y ?? x), default: () => "" }),
  finalAnswer: Annotation({ reducer: (x, y) => (y ?? x), default: () => "" }),
  cumulativeTokens: Annotation({ reducer: (x, y) => (x || 0) + (y || 0), default: () => 0 }),
  traceId: Annotation({ reducer: (x, y) => (y ?? x), default: () => "trace-" + Date.now() }),
});

// Helper for calling Gemini 2.5 Flash with fast retry backoff & key rotation
async function generateContentWithFallback(contents, config) {
  const models = ["gemini-2.5-flash", "gemini-2.0-flash"];
  let lastError;

  const mergedConfig = {
    maxOutputTokens: 1200,
    ...config
  };

  for (let attempt = 1; attempt <= 3; attempt++) {
    const model = models[(attempt - 1) % models.length];
    try {
      const ai = getGoogleGenAIClient();
      const response = await ai.models.generateContent({
        model,
        contents,
        config: mergedConfig
      });
      return response;
    } catch (err) {
      lastError = err;
      const isRateLimit = (err.status === 429 || (err.message && (err.message.includes("429") || err.message.includes("RESOURCE_EXHAUSTED"))));
      if (isRateLimit) {
        rotateApiKey();
        console.warn(`[Gemini Rate Limit] 429 on attempt ${attempt}/3. Retrying in 1.5s...`);
        await new Promise(r => setTimeout(r, 1500));
      } else {
        break;
      }
    }
  }
  throw lastError;
}

// Node 1: Supervisor Router Agent
async function supervisorNode(state) {
  const { userQuery, traceId } = state;
  const startTime = Date.now();
  try {
    const response = await generateContentWithFallback(
      [{ role: 'user', parts: [{ text: `Analyze user intent and choose route: "RETRIEVE", "ANALYZE_CODE", or "BOTH". Respond ONLY with one string.\n\nUser Question: ${userQuery}` }] }],
      { systemInstruction: "You are a Supervisor Agent routing queries. Respond strictly with RETRIEVE, ANALYZE_CODE, or BOTH.", maxOutputTokens: 10 }
    );

    const route = response.text?.trim().toUpperCase() || "BOTH";
    const validRoute = ["RETRIEVE", "ANALYZE_CODE", "BOTH"].includes(route) ? route : "BOTH";
    const tokens = response.usageMetadata?.totalTokenCount || 50;

    logAgentAction({
      traceId,
      agent: 'Supervisor',
      tool: 'RouteDecision',
      input: userQuery,
      output: validRoute,
      durationMs: Date.now() - startTime,
    });

    return { nextRoute: validRoute, cumulativeTokens: tokens };
  } catch (err) {
    console.error("Supervisor Agent error:", err.message || err);
    return { nextRoute: "BOTH", cumulativeTokens: 50 };
  }
}

// Node 2: Retriever Agent (Pinecone RAG)
async function retrieverAgentNode(state) {
  const { userQuery, traceId } = state;
  const startTime = Date.now();
  try {
    const embeddings = new Gemini768Embeddings({
      modelName: EMBEDDING_MODEL,
    });

    const queryVector = await embeddings.embedQuery(userQuery);
    const pinecone = new Pinecone({ apiKey: process.env.PINECONE_API_KEY });
    const pineconeIndex = pinecone.Index(process.env.PINECONE_INDEX_NAME);

    const searchResults = await pineconeIndex.query({
      topK: 6,
      vector: queryVector,
      includeMetadata: true,
    });

    const context = (searchResults.matches || [])
      .map(match => match.metadata?.text || '')
      .filter(Boolean)
      .join("\n\n---\n\n");

    const sanitizedContext = sanitizeText(context);

    logAgentAction({
      traceId,
      agent: 'Retriever',
      tool: 'PineconeQuery',
      input: userQuery,
      output: `Retrieved ${searchResults.matches?.length || 0} document matches`,
      durationMs: Date.now() - startTime,
    });

    return { retrievedContext: sanitizedContext };
  } catch (error) {
    console.error("Retriever Agent error:", error.message || error);
    return { retrievedContext: "" };
  }
}

// Node 3: Code & Complexity Analyzer Agent
async function codeAnalyzerAgentNode(state) {
  const { userQuery, traceId, cumulativeTokens } = state;
  const startTime = Date.now();

  if (cumulativeTokens > MAX_TOKEN_BUDGET) {
    return { codeAnalysis: "⚠️ Per-request token cap reached. Terminating early for cost control." };
  }

  try {
    const response = await generateContentWithFallback(
      [{ role: 'user', parts: [{ text: userQuery }] }],
      {
        systemInstruction: `You are an expert Algorithm & Complexity Engineer. Be crisp and concise:
1. Optimal Data Structure Choice.
2. Big-O Time & Space Complexity.
3. Clean Code Solution in Python/C++.`,
        maxOutputTokens: 1000,
      }
    );

    const output = sanitizeText(response.text || "");
    const tokens = response.usageMetadata?.totalTokenCount || 200;

    logAgentAction({
      traceId,
      agent: 'CodeAnalyzer',
      tool: 'GeminiComplexityAnalysis',
      input: userQuery,
      output: output.substring(0, 100) + "...",
      durationMs: Date.now() - startTime,
    });

    return { codeAnalysis: output, cumulativeTokens: tokens };
  } catch (error) {
    console.error("CodeAnalyzer Agent error:", error.message || error);
    return { codeAnalysis: "" };
  }
}

// Node 4: Synthesizer Agent
async function synthesizerAgentNode(state) {
  const { userQuery, retrievedContext, codeAnalysis, history, traceId, cumulativeTokens } = state;
  const startTime = Date.now();

  if (cumulativeTokens > MAX_TOKEN_BUDGET) {
    return { finalAnswer: "⚠️ Request reached maximum token budget cap (8000 tokens)." };
  }

  try {
    const prompt = `User Query: ${userQuery}\n\nDocument Context:\n${retrievedContext || 'N/A'}\n\nAlgorithm Analysis:\n${codeAnalysis || 'N/A'}`;

    const currentHistory = [{ role: 'user', parts: [{ text: prompt }] }];

    const response = await generateContentWithFallback(
      currentHistory,
      {
        systemInstruction: `You are a Senior Data Structure & Algorithm Expert.
Synthesize document context and algorithmic analysis into a clear, direct, well-formatted response. Keep it concise so it renders instantly.`,
        maxOutputTokens: 1500,
      }
    );

    const answer = sanitizeText(response.text || "Could not generate final response.");
    const tokens = response.usageMetadata?.totalTokenCount || 300;

    const updatedHistory = [
      ...(history || []),
      { role: 'user', parts: [{ text: userQuery }] },
      { role: 'model', parts: [{ text: answer }] }
    ];

    logAgentAction({
      traceId,
      agent: 'Synthesizer',
      tool: 'FinalSynthesis',
      input: userQuery,
      output: answer.substring(0, 100) + "...",
      durationMs: Date.now() - startTime,
    });

    return { finalAnswer: answer, history: updatedHistory, cumulativeTokens: tokens };
  } catch (error) {
    console.error("Synthesizer Agent error:", error.message || error);
    const errMsg = error.message || String(error);
    if (errMsg.includes("429") || errMsg.includes("RESOURCE_EXHAUSTED")) {
      return { finalAnswer: "⏱️ **Gemini 2.5 Flash Rate Limit Reached (Free Tier)**\n\nGoogle Gemini API Free Tier allows 15 requests/minute. Please wait ~15-30 seconds before sending your next question." };
    }
    return { finalAnswer: `An error occurred while compiling the response: ${errMsg}` };
  }
}

// Conditional Routing Logic
function routeDecision(state) {
  const route = state.nextRoute;
  if (route === "RETRIEVE") return "retriever";
  if (route === "ANALYZE_CODE") return "codeAnalyzer";
  return "bothBranch";
}

// Build Multi-Agent LangGraph Workflow with Recursion Limit 15
const workflow = new StateGraph(SwarmState)
  .addNode("supervisor", supervisorNode)
  .addNode("retriever", retrieverAgentNode)
  .addNode("codeAnalyzer", codeAnalyzerAgentNode)
  .addNode("synthesizer", synthesizerAgentNode)
  .addEdge(START, "supervisor")
  .addConditionalEdges("supervisor", routeDecision, {
    retriever: "retriever",
    codeAnalyzer: "codeAnalyzer",
    bothBranch: "retriever",
  })
  .addEdge("retriever", "codeAnalyzer")
  .addEdge("codeAnalyzer", "synthesizer")
  .addEdge("synthesizer", END);

export const multiAgentSwarmApp = workflow.compile({
  recursionLimit: 15,
});
