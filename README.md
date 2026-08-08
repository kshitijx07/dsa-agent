# 🤖 DSA Multi-Agent LangGraph Swarm & MCP Server

A production-grade **Multi-Agent RAG Swarm & Model Context Protocol (MCP) Server** built with **LangGraph**, **Pinecone (768-dim vector store)**, **Google Gemini 2.5 Flash**, **Express API Backend**, and a **React 19 + Tailwind CSS** frontend.

---

## 📁 Clean Directory Structure

```
dsa-agent/
├── backend/                 # Backend Server & MCP Tools
│   ├── server.js            # Express API Backend (Port 3001)
│   └── mcp-server.js        # Model Context Protocol (MCP) Stdio Server
├── core/                    # LangGraph Swarm & RAG Core Engine
│   ├── indexer.js           # PDF loading & Pinecone 768-dim vector indexer
│   ├── multiAgentGraph.js   # LangGraph Supervisor & Worker Nodes
│   └── cliQuery.js          # Terminal CLI interactive chat
├── docs/                    # Source PDF Documents
│   └── dsa.pdf              # Knowledge base document
├── src/                     # React 19 + Tailwind CSS Frontend Application
│   ├── assets/              # App styles & assets
│   ├── components/          # Reusable UI components
│   │   ├── Header.jsx       # Top navigation header
│   │   ├── GeminiChatView.jsx # Main Gemini AI Chat view
│   │   ├── PinterestCard.jsx  # Pinterest Masonry feed card
│   │   ├── AgentGraphVisualizer.jsx # Interactive agent workflow graph
│   │   ├── McpToolTester.jsx  # Interactive MCP tool execution panel
│   │   └── Pinecone3DCanvas.jsx # 3D Vector Radar Canvas background
│   ├── App.jsx              # Main App layout & tabs state
│   └── main.jsx             # React entry point
├── dist/                    # Production bundle output
├── index.html               # Frontend HTML root
├── vite.config.js           # Vite configuration & dev proxy
├── package.json             # NPM dependencies & scripts
├── .env.example             # Environment variables template
└── README.md                # Project documentation
```

---

## ⚡ Quick Start

### 1. Install Dependencies
```bash
npm install
```

### 2. Configure Environment Variables
Copy `.env.example` to `.env` and fill in your keys:
```env
GEMINI_API_KEY=your_gemini_api_key
PINECONE_API_KEY=your_pinecone_api_key
PINECONE_INDEX_NAME=kshitij
GEMINI_MODEL=gemini-2.5-flash
GEMINI_EMBEDDING_MODEL=gemini-embedding-001
```

### 3. Run Document Indexing (Pinecone 768-dim)
```bash
npm run index
```

### 4. Start Development Servers
Start the Express API Backend:
```bash
npm run server
```
Start the React Frontend Dev Server:
```bash
npm run dev
```

Open **`http://localhost:3000`** in your browser!

---

## 🛠️ Available NPM Scripts

| Command | Description |
|---|---|
| `npm run dev` | Start Vite React dev server (`http://localhost:3000`) |
| `npm run server` | Start Express API backend (`http://localhost:3001`) |
| `npm run mcp` | Start Model Context Protocol (MCP) Stdio Server |
| `npm run index` | Load `./docs/dsa.pdf`, generate 768-dim embeddings & upsert to Pinecone |
| `npm run chat` | Run interactive terminal CLI chat session |
| `npm run build` | Build production React web app bundle |

---

## 📦 Model Context Protocol (MCP) Integration

To use the MCP Server in Claude Desktop or Antigravity IDE:

```json
{
  "mcpServers": {
    "dsa-pinecone-rag": {
      "command": "node",
      "args": ["c:/Users/kshit/Desktop/langhgraph/backend/mcp-server.js"],
      "env": {
        "GEMINI_API_KEY": "YOUR_KEY",
        "PINECONE_API_KEY": "YOUR_KEY",
        "PINECONE_INDEX_NAME": "kshitij"
      }
    }
  }
}
```

---

## 📜 License
MIT License
