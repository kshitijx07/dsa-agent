import * as dotenv from 'dotenv';
dotenv.config();
import { Annotation, StateGraph, START, END } from "@langchain/langgraph";
import { Embeddings } from '@langchain/core/embeddings';
import { Pinecone } from '@pinecone-database/pinecone';
import { GoogleGenAI } from "@google/genai";

const GEMINI_MODEL = process.env.GEMINI_MODEL || "gemini-2.5-flash";
const EMBEDDING_MODEL = process.env.GEMINI_EMBEDDING_MODEL || "gemini-embedding-001";
const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

// Custom Embeddings class to output 768-dimension vectors with retries
class Gemini768Embeddings extends Embeddings {
  constructor(fields) {
    super(fields);
    this.ai = new GoogleGenAI({ apiKey: fields.apiKey });
    this.model = fields.modelName || 'gemini-embedding-001';
  }

  async _embedWithRetry(text, retries = 5) {
    for (let attempt = 1; attempt <= retries; attempt++) {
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
        if (attempt === retries) throw err;
        await new Promise(r => setTimeout(r, 1000 * attempt));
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

// 1. Define Multi-Agent Swarm State Schema
export const SwarmState = Annotation.Root({
  userQuery: Annotation({ reducer: (x, y) => (y ?? x), default: () => "" }),
  history: Annotation({ reducer: (x, y) => (y ?? x), default: () => [] }),
  nextRoute: Annotation({ reducer: (x, y) => (y ?? x), default: () => "RETRIEVE" }),
  retrievedContext: Annotation({ reducer: (x, y) => (y ?? x), default: () => "" }),
  codeAnalysis: Annotation({ reducer: (x, y) => (y ?? x), default: () => "" }),
  finalAnswer: Annotation({ reducer: (x, y) => (y ?? x), default: () => "" }),
});

// Node 1: Supervisor Router Agent
async function supervisorNode(state) {
  const { userQuery } = state;
  try {
    const response = await ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: [{ role: 'user', parts: [{ text: `Analyze the user's intent and choose the best route: "RETRIEVE", "ANALYZE_CODE", or "BOTH". Respond with ONLY one of these three strings.\n\nUser Question: ${userQuery}` }] }],
      config: {
        systemInstruction: "You are a Supervisor Agent routing queries to worker agents. Respond strictly with RETRIEVE, ANALYZE_CODE, or BOTH.",
      },
    });

    const route = response.text?.trim().toUpperCase() || "BOTH";
    const validRoute = ["RETRIEVE", "ANALYZE_CODE", "BOTH"].includes(route) ? route : "BOTH";
    return { nextRoute: validRoute };
  } catch (err) {
    return { nextRoute: "BOTH" };
  }
}

// Node 2: Retriever Agent (Pinecone RAG)
async function retrieverAgentNode(state) {
  const { userQuery } = state;
  console.log("🔍 [Agent: Retriever] Querying Pinecone vector store...");
  try {
    const embeddings = new Gemini768Embeddings({
      apiKey: process.env.GEMINI_API_KEY,
      modelName: EMBEDDING_MODEL,
    });

    const queryVector = await embeddings.embedQuery(userQuery);
    const pinecone = new Pinecone({ apiKey: process.env.PINECONE_API_KEY });
    const pineconeIndex = pinecone.Index(process.env.PINECONE_INDEX_NAME);

    const searchResults = await pineconeIndex.query({
      topK: 8,
      vector: queryVector,
      includeMetadata: true,
    });

    const context = (searchResults.matches || [])
      .map(match => match.metadata?.text || '')
      .filter(Boolean)
      .join("\n\n---\n\n");

    return { retrievedContext: context };
  } catch (error) {
    console.error("❌ [Agent: Retriever] Error:", error.message || error);
    return { retrievedContext: "" };
  }
}

// Node 3: Code & Complexity Analyzer Agent
async function codeAnalyzerAgentNode(state) {
  const { userQuery } = state;
  console.log("⚡ [Agent: Code Analyzer] Analyzing time/space complexity & algorithm design...");
  try {
    const response = await ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: [{ role: 'user', parts: [{ text: userQuery }] }],
      config: {
        systemInstruction: `You are an expert Algorithm & Complexity Engineer.
Provide:
1. Optimal Data Structure Choice.
2. Big-O Time Complexity Analysis.
3. Big-O Auxiliary Space Complexity.
4. Production-Ready Code Solution with Edge Case handling.`,
      },
    });

    return { codeAnalysis: response.text || "" };
  } catch (error) {
    console.error("❌ [Agent: Code Analyzer] Error:", error.message || error);
    return { codeAnalysis: "" };
  }
}

// Node 4: Synthesizer Agent
async function synthesizerAgentNode(state) {
  const { userQuery, retrievedContext, codeAnalysis, history } = state;
  console.log("🎨 [Agent: Synthesizer] Compiling final answer from worker agents...");
  try {
    const prompt = `User Query: ${userQuery}\n\nDocument Context (PDF):\n${retrievedContext || 'N/A'}\n\nAlgorithm Analysis:\n${codeAnalysis || 'N/A'}`;

    const currentHistory = [...(history || []), { role: 'user', parts: [{ text: prompt }] }];

    const response = await ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: currentHistory,
      config: {
        systemInstruction: `You are a Senior Data Structure & Algorithm Expert.
Synthesize the provided document context and algorithmic analysis into a clean, educational, and complete response.
If document context is provided, ground theoretical explanations in it.
Provide clear code formatting and complexity summaries.`,
      },
    });

    const answer = response.text || "Could not generate final response.";
    const updatedHistory = [
      ...(history || []),
      { role: 'user', parts: [{ text: userQuery }] },
      { role: 'model', parts: [{ text: answer }] }
    ];

    return { finalAnswer: answer, history: updatedHistory };
  } catch (error) {
    console.error("❌ [Agent: Synthesizer] Error:", error.message || error);
    return { finalAnswer: "An error occurred while compiling the final response." };
  }
}

// Conditional Routing Logic
function routeDecision(state) {
  const route = state.nextRoute;
  if (route === "RETRIEVE") return "retriever";
  if (route === "ANALYZE_CODE") return "codeAnalyzer";
  return "bothBranch";
}

// Build Multi-Agent LangGraph Workflow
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

export const multiAgentSwarmApp = workflow.compile();
