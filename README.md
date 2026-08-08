# Multi-Agent LangGraph Swarm & MCP Server for DSA

A production-grade **Multi-Agent LangGraph System** and **Model Context Protocol (MCP) Server** for Data Structures & Algorithms, powered by Pinecone Vector DB and Google Gemini (`gemini-2.5-flash` & `gemini-embedding-001`).

---

## 🤖 Multi-Agent Graph Architecture (`multi-agent-graph.js`)

```
                  ┌────────────────────┐
                  │  Supervisor Agent  │ (Routes Intent)
                  └─────────┬──────────┘
                            │
        ┌───────────────────┴───────────────────┐
        ▼                                       ▼
┌───────────────┐                       ┌───────────────┐
│ Retriever     │                       │ Code Analyzer │
│ Agent         │                       │ Agent         │
│ (Pinecone RAG)│                       │ (Big-O, Code) │
└───────┬───────┘                       └───────┬───────┘
        │                                       │
        └───────────────────┬───────────────────┘
                            ▼
                  ┌────────────────────┐
                  │ Synthesizer Agent  │ (Compiles Final Answer)
                  └─────────┬──────────┘
                            ▼
                         [ END ]
```

---

## 🔌 Model Context Protocol (MCP) Server (`mcp-server.js`)

Exposes two standard MCP tools over `stdio` transport for integration with IDEs (Claude Desktop, Cursor, VSCode, Antigravity):

1. **`query_dsa_knowledge_base`**: Performs 768-dimensional semantic similarity vector search against Pinecone index `kshitij`.
2. **`analyze_algorithm_complexity`**: Evaluates Big-O Time/Space complexity, edge cases, and optimizations for code snippets.

### How to Connect MCP Server to Claude Desktop / Cursor / VSCode
Add to your `mcp_config.json`:
```json
{
  "mcpServers": {
    "dsa-pinecone-rag": {
      "command": "node",
      "args": ["c:/Users/kshit/Desktop/langhgraph/mcp-server.js"],
      "env": {
        "GEMINI_API_KEY": "your_gemini_api_key",
        "PINECONE_API_KEY": "your_pinecone_api_key",
        "PINECONE_INDEX_NAME": "kshitij"
      }
    }
  }
}
```

---

## 📁 File Structure
- [`multi-agent-graph.js`](file:///c:/Users/kshit/Desktop/langhgraph/multi-agent-graph.js): LangGraph `StateGraph` defining Supervisor, Retriever, Code Analyzer, and Synthesizer agent nodes.
- [`mcp-server.js`](file:///c:/Users/kshit/Desktop/langhgraph/mcp-server.js): Official MCP Server using `@modelcontextprotocol/sdk`.
- [`query.js`](file:///c:/Users/kshit/Desktop/langhgraph/query.js): Interactive CLI chat interface invoking the Multi-Agent Swarm.
- [`index.js`](file:///c:/Users/kshit/Desktop/langhgraph/index.js): PDF document loading & 768-dim Pinecone vector indexing.

---

## 🚀 Commands

### 1. Document Indexing (Phase 1)
```bash
npm run index
```

### 2. Multi-Agent CLI Chat (Phase 2)
```bash
npm run chat
```

### 3. Launch MCP Server
```bash
npm run mcp
```
