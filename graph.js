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
export class Gemini768Embeddings extends Embeddings {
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
        const is429 = err?.status === 429 || err?.message?.includes("429") || err?.message?.includes("quota") || err?.message?.includes("RESOURCE_EXHAUSTED");
        if (is429) {
          let waitTime = 48000;
          const match = err?.message?.match(/retry in ([0-9.]+)s/i);
          if (match && match[1]) {
            waitTime = Math.ceil(parseFloat(match[1])) * 1000 + 2000;
          }
          console.warn(`\n⏳ Gemini API Rate limit hit. Pausing for ${Math.round(waitTime / 1000)}s...`);
          await new Promise(r => setTimeout(r, waitTime));
          attempt--;
          continue;
        }
        if (attempt === retries) throw err;
        await new Promise(r => setTimeout(r, 1000 * attempt));
      }
    }
  }

  async embedDocuments(texts) {
    const results = [];
    const BATCH_SIZE = 5;
    for (let i = 0; i < texts.length; i += BATCH_SIZE) {
      const chunk = texts.slice(i, i + BATCH_SIZE);
      const chunkPromises = chunk.map(text => this._embedWithRetry(text));
      const chunkResults = await Promise.all(chunkPromises);
      results.push(...chunkResults);
      if (i + BATCH_SIZE < texts.length) {
        await new Promise(r => setTimeout(r, 3000));
      }
    }
    return results;
  }

  async embedQuery(text) {
    return await this._embedWithRetry(text);
  }
}

// 1. Define LangGraph State Schema
export const RAGState = Annotation.Root({
  question: Annotation({
    reducer: (x, y) => (y ?? x),
    default: () => "",
  }),
  history: Annotation({
    reducer: (x, y) => (y ?? x),
    default: () => [],
  }),
  standaloneQuery: Annotation({
    reducer: (x, y) => (y ?? x),
    default: () => "",
  }),
  context: Annotation({
    reducer: (x, y) => (y ?? x),
    default: () => "",
  }),
  answer: Annotation({
    reducer: (x, y) => (y ?? x),
    default: () => "",
  }),
});

// Node 1: Rewrite Query Node
async function rewriteQueryNode(state) {
  const { question, history } = state;
  if (!history || history.length === 0) {
    return { standaloneQuery: question };
  }

  try {
    const tempHistory = [...history, { role: 'user', parts: [{ text: question }] }];
    const response = await ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: tempHistory,
      config: {
        systemInstruction: `You are a query rewriting expert. Based on the provided chat history, rephrase the "Follow Up user Question" into a complete, standalone question that can be understood without the chat history.
Only output the rewritten question and nothing else.`,
      },
    });

    const rewritten = response.text?.trim() || question;
    return { standaloneQuery: rewritten };
  } catch (error) {
    console.warn("⚠️ [LangGraph Node: rewriteQuery] Skipped due to API error. Using original question.");
    return { standaloneQuery: question };
  }
}

// Node 2: Retrieve Context Node
async function retrieveContextNode(state) {
  const { standaloneQuery } = state;
  try {
    const embeddings = new Gemini768Embeddings({
      apiKey: process.env.GEMINI_API_KEY,
      modelName: EMBEDDING_MODEL,
    });

    const queryVector = await embeddings.embedQuery(standaloneQuery);
    const pinecone = new Pinecone({ apiKey: process.env.PINECONE_API_KEY });
    const pineconeIndex = pinecone.Index(process.env.PINECONE_INDEX_NAME);

    const searchResults = await pineconeIndex.query({
      topK: 10,
      vector: queryVector,
      includeMetadata: true,
    });

    const context = (searchResults.matches || [])
      .map(match => match.metadata?.text || '')
      .filter(Boolean)
      .join("\n\n---\n\n");

    return { context };
  } catch (error) {
    console.error("❌ [LangGraph Node: retrieveContext] Error:", error.message || error);
    return { context: "" };
  }
}

// Node 3: Generate Answer Node
async function generateAnswerNode(state) {
  const { standaloneQuery, context, history } = state;
  try {
    const currentHistory = [...(history || []), { role: 'user', parts: [{ text: standaloneQuery }] }];

    const response = await ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: currentHistory,
      config: {
        systemInstruction: `You have to behave like a Data Structure and Algorithm Expert.
You will be given a context of relevant information and a user question.
Your task is to answer the user's question based ONLY on the provided context.
If the answer is not in the context, you must say "I could not find the answer in the provided document."
Keep your answers clear, concise, and educational.

Context: ${context}`,
      },
    });

    const answer = response.text || "I could not generate an answer.";
    const updatedHistory = [
      ...currentHistory,
      { role: 'model', parts: [{ text: answer }] }
    ];

    return { answer, history: updatedHistory };
  } catch (error) {
    console.error("❌ [LangGraph Node: generateAnswer] Error:", error.message || error);
    return { answer: "Sorry, an error occurred while processing your request." };
  }
}

// Build & Compile LangGraph StateGraph Workflow
const workflow = new StateGraph(RAGState)
  .addNode("rewriteQuery", rewriteQueryNode)
  .addNode("retrieveContext", retrieveContextNode)
  .addNode("generateAnswer", generateAnswerNode)
  .addEdge(START, "rewriteQuery")
  .addEdge("rewriteQuery", "retrieveContext")
  .addEdge("retrieveContext", "generateAnswer")
  .addEdge("generateAnswer", END);

export const ragGraphApp = workflow.compile();
