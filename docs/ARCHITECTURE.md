# Multi-Agent DSA Intelligence Platform — Architecture & Engineering Specification

## 1. Phase 0: Repository Audit (Current State vs. Target State)

### 1.1 Audited Baseline (`dsa-multi-agent-swarm` v2.0.0)

| Component | Current Verified State | Disconnected / Missing Gaps | Target State |
| :--- | :--- | :--- | :--- |
| **Vector & Relational Storage** | Pinecone (`@pinecone-database/pinecone` `^5.0.2`, index `kshitij`, 768-dim, 227 chunks). No relational database. | No local DB via Docker Compose; mandatory external Pinecone account; no lexical search, parent-child links, sync state, or job queue persistence. | **PostgreSQL 16 + `pgvector`** (`hnsw` cosine index + `tsvector` GIN full-text search + JSONB) via `VectorStore` interface; `PostgresPgvectorStore` default, `PineconeVectorStore` optional adapter + migration tool. |
| **RAG Ingestion Pipeline** | `core/indexer.js` uses `PDFLoader` on `docs/dsa.pdf` with fixed `RecursiveCharacterTextSplitter(1000, 200)` and `piiRedactor.js`. | No connector abstraction; no incremental hashing/sync; no structure-aware or code-aware chunking; no parent-child context expansion; no Codeforces/external problem adapter; no job queue. | Modular `ingestion/` pipeline with `SourceConnector`s (PDF, Markdown, Codeforces API, authorized URL), structure/code-aware chunkers, parent-child relations, SHA-256 content-hash idempotency, dimension-verified `EmbeddingProvider`, and SQS / PostgreSQL job queue. |
| **LangGraph Orchestration** | `core/multiAgentGraph.js` compiles a 4-node `StateGraph` (`supervisor`, `retriever`, `codeAnalyzer`, `synthesizer`), `MAX_TOKEN_BUDGET=8000`, `recursionLimit=15`, 4-key Gemini rotation. | `addEdge("retriever", "codeAnalyzer")` forces `codeAnalyzer` even on `RETRIEVE`-only routes; no planning, problem-solving, or validation nodes; no parallel branches; no PostgreSQL checkpointer. | 7-node typed `StateGraph` (`intentClassifier`, `queryPlanner`, `retrievalAgent`, `problemSolver`, `codeAnalyzer`, `validator`, `synthesizer`), parallel retrieval+analysis branches, hint-first mode, bounded retries/timeouts, and `PgCheckpointer`. |
| **Prompt & Context Engineering** | System prompts embedded inline in `core/multiAgentGraph.js`, `backend/server.js`, and `backend/mcp-server.js`. | Prompt duplication across 3 files; no central token-budgeted context builder; basic regex sanitizer not mounted on Express routes. | Versioned prompt templates (`prompts/templates/`), `ContextBuilder` separating system/task/untrusted data, Zod structured output schemas, citation checks, and centralized `LLMHarness` with circuit breaker. |
| **Code Execution** | None. | Generated/submitted code is never compiled or executed. | Isolated ephemeral Docker container runner (`execution/sandboxRunner.js`) with `--network=none`, non-root user, CPU/RAM/PID/timeout/output limits, strict language allowlist (`cpp`, `java`, `python`, `javascript`), and explicit static-vs-runtime reporting. |
| **MCP Integration** | `backend/mcp-server.js` (`stdio`) exposes 2 tools (`query_dsa_knowledge_base`, `analyze_algorithm_complexity`) with `zod` + `ALLOWED_TOOLS`. | `zod` missing from explicit `package.json`; duplicates Gemini/Pinecone calls instead of sharing services; lacks problem search, hints, code analysis, and validation tools/resources/prompts. | 7 Zod-validated tools + MCP resources and prompt templates calling shared `services/dsaService.js`, with least-privilege allowlisting, rate limits, and audit logging. |
| **Backend API (`backend/server.js`)** | Express with `/api/chat`, `/api/mcp/query`, `/api/mcp/analyze`, `/api/stats`. | Uses `/api/stats` as K8s health probe; no `/api/v1/*`, no SSE streaming, no auth/rate-limiting/helmet, no `traceId` middleware, no ingestion/validation routes. | Versioned `/api/v1/*` + backward-compatible `/api/*`, SSE `/api/v1/chat/stream`, separate `/health/live` & `/health/ready`, `helmet`, rate limiter, API-key/bearer auth, trace IDs, centralized error handler. |
| **Frontend (`src/`)** | React 19 + Vite 6 + Tailwind v4 (`GeminiChatView`, `PinterestCard`, `AgentGraphVisualizer`, `McpToolTester`, `Pinecone3DCanvas`). | Hardcoded `SAMPLE_DSA_CARDS`; no code workspace, language selector, hint-first mode, execution panel, or source citations. | Enhanced React 19 studio with Problem-Solving Workspace, language selector, progressive hints, source citations, execution results, 7-node graph visualizer, 7-tool MCP tester, and knowledge explorer. |
| **Terraform & AWS Infrastructure** | `vpc`, `eks`, `ecr`, `s3`, `cloudfront_alb`, `waf`, `elasticache`, `sqs`, `secrets`, `signer`, `iam_oidc`. | `elasticache`, `sqs`, `secrets`, and `signer` are provisioned in Terraform **but disconnected** from runtime code and CI/CD; no RDS PostgreSQL module. | Added `terraform/modules/rds_postgres/` (pgvector-compatible PostgreSQL 16 + automated backups + SG); runtime optionally integrates Redis & SQS when env vars are set; CI/CD uses IAM OIDC, blocking Trivy scan, tests, evals, and migrations. |

---

## 2. Target End-to-End Architecture

```mermaid
flowchart TD
    subgraph Clients ["Clients & External Consumers"]
        Web["React 19 + Vite SPA\n(Chat, Solver Workspace, Graph, MCP Tester, Knowledge)"]
        IDE["MCP Client (Claude Desktop / IDE)\nvia stdio transport"]
        CLI["CLI Runner (core/cliQuery.js)"]
    end

    subgraph Edge ["AWS Edge & Routing (Production) / Local Proxy"]
        WAF["AWS WAFv2"] --> CF["AWS CloudFront CDN\n(/* -> S3 OAC, /api/* -> ALB)"]
        CF --> ALB["AWS ALB (Port 3001)"]
    end

    subgraph AppTier ["Application & Orchestration Tier (EKS / Docker Compose)"]
        API["Express API Server (backend/server.js)\nAuth, RateLimit, Sanitizer, TraceID, SSE"]
        MCP["MCP Stdio Server (backend/mcp-server.js)\n7 Tools + Resources + Prompts"]
        Service["Shared Application Services (services/dsaService.js)"]
        Graph["7-Node LangGraph Swarm (core/multiAgentGraph.js)"]
        Prompt["Prompt & Context Harness (prompts/)\nLLMHarness + CircuitBreaker + Key Rotation"]
        Sandbox["Isolated Code Sandbox Adapter (execution/)\nDocker ephemeral --network=none"]
        Worker["Ingestion Worker (ingestion/worker.js)\nConnectors -> Chunkers -> PII Redactor -> Embeddings"]
    end

    subgraph DataTier ["Persistence, Queue & External Providers"]
        PG[("PostgreSQL 16 + pgvector\nVectors, FTS tsvector, Checkpoints, Jobs, Audit")]
        Redis[("Redis (Optional)\nRate Limit & Cache")]
        Queue["Job Queue (PostgreSQL Local / AWS SQS FIFO)"]
        Gemini["Google Gemini API\n(gemini-2.5-flash + gemini-embedding-001)"]
        CFAPI["Codeforces Public API\n(Authorized Problem Metadata)"]
        Pinecone[("Pinecone (Optional VectorStore Adapter)")]
    end

    Web --> WAF
    ALB --> API
    IDE --> MCP
    CLI --> Service
    API --> Service
    MCP --> Service
    Service --> Graph
    Service --> PG
    Service --> Redis
    Service --> Queue
    Graph --> Prompt
    Graph --> PG
    Graph --> Sandbox
    Prompt --> Gemini
    Worker --> Queue
    Worker --> CFAPI
    Worker --> Gemini
    Worker --> PG
    Worker -. optional .-> Pinecone
```

---

## 3. LangGraph Multi-Agent Workflow

```mermaid
stateDiagram-v2
    [*] --> intentClassifier
    intentClassifier --> queryPlanner: classified intent & mode
    queryPlanner --> retrievalAgent: NEEDS_RETRIEVAL / PROBLEM_SOLVE / HYBRID
    queryPlanner --> codeAnalyzer: CODE_ANALYSIS / DEBUG only
    retrievalAgent --> problemSolver: PROBLEM_SOLVE / CONCEPTUAL / HYBRID
    retrievalAgent --> codeAnalyzer: DEBUG / ANALYSIS with context
    problemSolver --> validator: implementation or hints generated
    codeAnalyzer --> validator: complexity & bug analysis ready
    validator --> synthesizer: static/runtime check attached
    synthesizer --> [*]: cited Markdown + checkpoint persisted
```

### Agent Contracts & Guardrails
* **`intentClassifier`**: Classifies into `CONCEPTUAL_DSA`, `PROBLEM_SOLVING`, `CODE_ANALYSIS`, `DEBUGGING`, `PROBLEM_LOOKUP`, or `MULTI_CAPABILITY`, and records `needsRetrieval`, `needsProblemSolver`, `needsCodeAnalysis`, `needsValidation`.
* **`queryPlanner`**: Extracts structured constraints, input domain, target language (`cpp`, `java`, `python`, `javascript`), topics, retrieval queries, and hint-first preference using Zod-validated JSON output.
* **`retrievalAgent`**: Executes hybrid search in PostgreSQL (`pgvector` cosine similarity + `tsvector` GIN lexical search + Reciprocal Rank Fusion + metadata filtering + diversity deduplication + parent-section expansion).
* **`problemSolver`**: Develops optimal approaches, trade-offs, pseudocode, and multi-language code, or produces progressive tiered hints when `hintMode` is enabled.
* **`codeAnalyzer`**: Evaluates user-submitted code for correctness bugs, edge cases, time/auxiliary-space complexity, and optimization paths.
* **`validator`**: Runs deterministic static consistency checks and—when `executeCode` is requested and sandbox runtime is available—invokes `execution/sandboxRunner.js` to produce verified runtime results (never claiming runtime execution if none ran).
* **`synthesizer`**: Assembles the final response strictly grounded in retrieved citations (`[source_id#chunk]`), execution results, and complexity analysis within `MAX_TOKEN_BUDGET`.
* **Bounds**: `recursionLimit: 15`, `MAX_MODEL_CALLS = 10`, `MAX_TOKEN_BUDGET = 12000`, per-call timeout & circuit breaker, and PostgreSQL state checkpointing (`PgCheckpointer`).

---

## 4. Database Entity-Relationship Diagram (PostgreSQL + `pgvector`)

```mermaid
erDiagram
    sources ||--o{ documents : owns
    sources ||--o{ sync_checkpoints : tracks
    sources ||--o{ ingestion_jobs : schedules
    documents ||--o{ parent_sections : contains
    documents ||--o{ chunks : splits_into
    parent_sections ||--o{ chunks : groups
    conversations ||--o{ conversation_turns : logs
    conversations ||--o{ langgraph_checkpoints : checkpoints

    sources {
        uuid id PK
        text name
        text source_type
        text connector_key
        text uri
        text license
        jsonb config
        text status
        timestamptz last_synced_at
    }
    documents {
        uuid id PK
        uuid source_id FK
        text external_id
        text title
        text doc_type
        text content_hash
        int version
        text language
        text difficulty
        jsonb topics
        jsonb metadata
        boolean is_deleted
    }
    parent_sections {
        uuid id PK
        uuid document_id FK
        text section_key
        text heading
        int page_start
        int page_end
        text content
        jsonb metadata
    }
    chunks {
        uuid id PK
        uuid document_id FK
        uuid parent_section_id FK
        int chunk_index
        text content
        text content_hash
        int token_count
        text embedding_model
        int embedding_dim
        vector_768 embedding
        tsvector tsv
        jsonb metadata
    }
```

---

## 5. Request & Ingestion Sequence Flows

### 5.1 Hybrid Query & Validation Sequence
```mermaid
sequenceDiagram
    autonumber
    actor User
    participant API as Express API / MCP / CLI
    participant Service as dsaService
    participant Graph as LangGraph Swarm
    participant PG as PostgreSQL + pgvector
    participant LLM as Gemini LLMHarness
    participant Sandbox as Isolated Sandbox

    User->>API: POST /api/v1/chat (or /stream SSE)
    API->>API: TraceID + Auth + RateLimit + Sanitizer
    API->>Service: solveOrAsk(input)
    Service->>Graph: invoke / stream(SwarmState, thread_id)
    Graph->>PG: Load checkpoint (PgCheckpointer)
    Graph->>LLM: intentClassifier + queryPlanner (Zod JSON)
    Graph->>PG: Hybrid Search (Cosine + tsvector + RRF + Parent Expansion)
    Graph->>LLM: problemSolver / codeAnalyzer
    opt executeCode == true & sandbox enabled
        Graph->>Sandbox: Run code in ephemeral --network=none container
        Sandbox-->>Graph: stdout, stderr, exitCode, durationMs
    end
    Graph->>LLM: synthesizer (with grounded citations)
    Graph->>PG: Save checkpoint + audit_logs
    Service-->>API: Answer, citations, complexity, execution, traceId
    API-->>User: JSON / SSE stream
```

### 5.2 Ingestion Lifecycle
`Source Registration` -> `Queue Job (PG / SQS)` -> `Connector Fetch (PDF/MD/Codeforces/URL)` -> `PII Redaction` -> `Structure/Code-Aware Chunking` -> `SHA-256 Deduplication` -> `Dimension-Verified Batch Embedding` -> `Idempotent PostgreSQL/pgvector Upsert` -> `Sync Checkpoint Update`.

---

## 6. Offline Retrieval Evaluation Report (Measured)

Executed via `npm run eval -- --offline` against [`eval/goldenDataset.json`](../eval/goldenDataset.json) (6 representative DSA queries across conceptual, algorithm identification, problem-solving, complexity analysis, and edge-case categories, using `LocalHashEmbeddingProvider` + `chunkStructuredDocument` over `./docs/dsa.pdf` and curated DSA reference chunks):

| Mode | Recall@5 | Precision@5 | MRR | nDCG@5 |
| :--- | :---: | :---: | :---: | :---: |
| `dense` (768-dim cosine) | 1.0000 | 0.4333 | 1.0000 | 0.9755 |
| `lexical` (keyword overlap) | 1.0000 | 0.5333 | 1.0000 | 0.9722 |
| `hybrid` (RRF `k=60` + rerank + dedup) | 1.0000 | 0.5333 | 1.0000 | 0.9637 |

*Note:* Live PostgreSQL (`pgvector` HNSW + `tsvector` GIN + `gemini-embedding-001`) evaluation requires a running PostgreSQL instance and `GEMINI_API_KEY`; run `npm run migrate && npm run index && npm run eval -- --live` to record live production metrics.

---

## 7. Honest Implementation & Credential Boundaries
- **Implemented & Verified Locally (Mocked/Offline)**: Syntax check across 45 JS modules, 18/18 unit & adversarial tests, 2/2 mocked LangGraph + Express SSE integration tests, 1/1 mocked E2E HTTP journey, Vite React 19 production build, and offline retrieval evaluation.
- **Requires Running Services / Credentials**:
  - Live PostgreSQL (`pgvector/pgvector:pg16` via `docker compose up` or AWS RDS PostgreSQL 16) for `npm run migrate`, `PgCheckpointer` persistence, and `PostgresPgvectorStore`.
  - `GEMINI_API_KEY` for live Gemini 2.5 Flash reasoning and `gemini-embedding-001` 768-dim embeddings.
  - Docker daemon + `SANDBOX_MODE=docker` for isolated runtime code execution.
  - Optional `REDIS_URL`, `SQS_QUEUE_URL`, `PINECONE_API_KEY`, and `OPENAI_COMPATIBLE_*`.

### Live PostgreSQL + `pgvector` Evaluation Report (Measured)
Executed via `node eval/runEval.js --live` against live PostgreSQL 16 (`pgvector` HNSW cosine + `tsvector` GIN + `gemini-embedding-001` 768-dim over 211 chunks ingested from `./docs/dsa.pdf`):

| Mode | Recall@5 | Precision@5 | MRR | nDCG@5 |
| :--- | :---: | :---: | :---: | :---: |
| `dense` (`pgvector` HNSW cosine) | 0.8333 | 0.3889 | 0.7222 | 0.7500 |
| `lexical` (PostgreSQL `tsvector` GIN) | 0.8333 | 0.3889 | 0.6667 | 0.7103 |
| `hybrid` (`RRF k=60` + rerank + dedup) | 0.8333 | 0.3889 | **0.7500** | **0.7718** |
