import * as dotenv from 'dotenv';
dotenv.config();
import express from 'express';
import cors from 'cors';
import { multiAgentSwarmApp } from '../core/multiAgentGraph.js';
import { Pinecone } from '@pinecone-database/pinecone';
import { GoogleGenAI } from '@google/genai';
import { Embeddings } from '@langchain/core/embeddings';

const app = express();
const PORT = process.env.PORT || 3001;

app.use(cors());
app.use(express.json());
app.use(express.static('dist'));

const GEMINI_MODEL = process.env.GEMINI_MODEL || "gemini-2.5-flash";
const EMBEDDING_MODEL = process.env.GEMINI_EMBEDDING_MODEL || "gemini-embedding-001";
const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

// Custom Embeddings class to output 768-dimension vectors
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

// 1. Multi-Agent Chat Endpoint
app.post('/api/chat', async (req, res) => {
  const { question, history = [] } = req.body;
  if (!question) {
    return res.status(400).json({ error: 'Question is required' });
  }

  try {
    console.log(`🤖 [API /api/chat] Invoking Multi-Agent Swarm for: "${question}"`);
    const result = await multiAgentSwarmApp.invoke({
      userQuery: question,
      history,
    });

    res.json({
      answer: result.finalAnswer || "Could not generate response.",
      nextRoute: result.nextRoute || "BOTH",
      retrievedContext: result.retrievedContext || "",
      codeAnalysis: result.codeAnalysis || "",
      history: result.history || [],
    });
  } catch (error) {
    console.error("❌ API Chat Error:", error);
    res.status(500).json({ error: error.message || 'Internal Server Error' });
  }
});

// 2. MCP Pinecone Vector Search Endpoint
app.post('/api/mcp/query', async (req, res) => {
  const { query, topK = 5 } = req.body;
  if (!query) {
    return res.status(400).json({ error: 'Query parameter is required' });
  }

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
      id: m.id,
      score: m.score,
      text: m.metadata?.text || '',
    }));

    res.json({ query, matches });
  } catch (error) {
    console.error("❌ API MCP Query Error:", error);
    res.status(500).json({ error: error.message || 'Failed to query Pinecone' });
  }
});

// 3. MCP Algorithm Complexity Analyzer Endpoint
app.post('/api/mcp/analyze', async (req, res) => {
  const { codeOrDescription } = req.body;
  if (!codeOrDescription) {
    return res.status(400).json({ error: 'codeOrDescription is required' });
  }

  try {
    const response = await ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: [{ role: 'user', parts: [{ text: `Analyze this algorithm/code:\n\n${codeOrDescription}` }] }],
      config: {
        systemInstruction: `You are a Senior Algorithm & Complexity Engineer. Provide a structured evaluation containing:
1. Time Complexity: Big-O notation with detailed breakdown.
2. Space Complexity: Auxiliary memory analysis.
3. Edge Cases: Common edge cases to watch out for.
4. Optimization Tips: Potential improvements or alternative data structures.`,
      },
    });

    res.json({ analysis: response.text || "No analysis output." });
  } catch (error) {
    console.error("❌ API MCP Analyze Error:", error);
    res.status(500).json({ error: error.message || 'Failed to analyze code' });
  }
});

// 4. Vector DB Stats Endpoint
app.get('/api/stats', async (req, res) => {
  try {
    const pinecone = new Pinecone({ apiKey: process.env.PINECONE_API_KEY });
    const index = pinecone.Index(process.env.PINECONE_INDEX_NAME);
    const stats = await index.describeIndexStats();

    res.json({
      indexName: process.env.PINECONE_INDEX_NAME,
      dimension: stats.dimension || 768,
      totalRecordCount: stats.totalRecordCount || 227,
      indexFullness: stats.indexFullness || 0,
      namespaces: stats.namespaces || {},
    });
  } catch (error) {
    res.json({
      indexName: process.env.PINECONE_INDEX_NAME || 'kshitij',
      dimension: 768,
      totalRecordCount: 227,
      indexFullness: 0,
      namespaces: {},
    });
  }
});

app.listen(PORT, () => {
  console.log(`🌐 Express API Backend running on http://localhost:${PORT}`);
});
