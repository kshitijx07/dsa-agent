import * as dotenv from 'dotenv';
dotenv.config();

import { PDFLoader } from '@langchain/community/document_loaders/fs/pdf';
import { RecursiveCharacterTextSplitter } from '@langchain/textsplitters';
import { Embeddings } from '@langchain/core/embeddings';
import { GoogleGenAI } from '@google/genai';
import { Pinecone } from '@pinecone-database/pinecone';
import { PineconeStore } from '@langchain/pinecone';
import { redactPII } from './utils/piiRedactor.js';

// Custom Embeddings class to output 768-dimension vectors with rate-limit auto-cooldown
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
          console.warn(`\n⏳ Gemini API Rate limit hit. Pausing for ${Math.round(waitTime / 1000)}s to reset quota...`);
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
      
      console.log(`Embedded ${Math.min(i + BATCH_SIZE, texts.length)} / ${texts.length} chunks...`);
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

async function indexDocument() {
  try {
    const PDF_PATH = './docs/dsa.pdf';
    console.log(`Loading PDF from ${PDF_PATH}...`);
    const pdfLoader = new PDFLoader(PDF_PATH);
    const rawDocs = await pdfLoader.load();
    console.log("PDF loaded successfully.");

    // Scrub PII before text splitting & embedding
    const sanitizedDocs = rawDocs.map(doc => {
      doc.pageContent = redactPII(doc.pageContent);
      return doc;
    });

    // Chunking
    const textSplitter = new RecursiveCharacterTextSplitter({
      chunkSize: 1000,
      chunkOverlap: 200,
    });
    const chunkedDocs = await textSplitter.splitDocuments(sanitizedDocs);
    console.log(`Chunking Completed: ${chunkedDocs.length} chunks created.`);

    // Attach embedding model metadata to chunk payloads
    const nowIso = new Date().toISOString();
    chunkedDocs.forEach(doc => {
      doc.metadata = {
        ...doc.metadata,
        embedding_model: process.env.GEMINI_EMBEDDING_MODEL || 'gemini-embedding-001',
        embedding_dim: 768,
        indexed_at: nowIso,
      };
    });

    // Vector Embedding model (768 Dimensions)
    const embeddings = new Gemini768Embeddings({
      apiKey: process.env.GEMINI_API_KEY,
      modelName: process.env.GEMINI_EMBEDDING_MODEL || 'gemini-embedding-001',
    });
    console.log("Embedding model configured (768 dimensions with PII redaction & metadata tagging).");

    // Initialize Pinecone Client
    const pinecone = new Pinecone({
      apiKey: process.env.PINECONE_API_KEY,
    });
    const pineconeIndex = pinecone.Index(process.env.PINECONE_INDEX_NAME);
    console.log(`Pinecone configured for index: ${process.env.PINECONE_INDEX_NAME}`);

    // Embed chunks & store in Pinecone
    await PineconeStore.fromDocuments(chunkedDocs, embeddings, {
      pineconeIndex,
      maxConcurrency: 3,
    });

    console.log("\n🎉 Data Stored successfully into Pinecone with PII redaction & model metadata tagging!");
  } catch (error) {
    if (error.code === 'ENOENT') {
      console.error("\n❌ PDF File Not Found:");
      console.error("Please place your 'dsa.pdf' file inside './docs/dsa.pdf' before running 'npm run index'.\n");
    } else {
      console.error("\n❌ Error during document indexing:", error.message || error);
    }
  }
}

indexDocument();
