<div align="center">

# DSA Multi-Agent LangGraph Intelligence Platform

**Production-Grade Multi-Agent AI Engineering System for Data Structures, Algorithms, Code Analysis, Progressive Tutoring, and Grounded Hybrid RAG**

[![Node.js](https://img.shields.io/badge/Node.js-22_ESM-339933?style=flat-square&logo=node.js&logoColor=white)](https://nodejs.org/)
[![LangGraph](https://img.shields.io/badge/LangGraph-StateGraph_8--Node-1C3C3C?style=flat-square)](https://langchain-ai.github.io/langgraphjs/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL_16-pgvector_HNSW_%2B_FTS-336791?style=flat-square&logo=postgresql&logoColor=white)](https://github.com/pgvector/pgvector)
[![MCP](https://img.shields.io/badge/Model_Context_Protocol-7_Zod_Tools-6B4FBB?style=flat-square)](https://modelcontextprotocol.io/)
[![React](https://img.shields.io/badge/React_19-Vite_6_%2B_Tailwind_v4-61DAFB?style=flat-square&logo=react&logoColor=black)](https://react.dev/)
[![Terraform](https://img.shields.io/badge/AWS-EKS_%2B_RDS_%2B_CloudFront_%2B_WAF-FF9900?style=flat-square&logo=amazonaws&logoColor=white)](./terraform)

</div>

---

## Table of Contents

1. [Executive Overview](#1-executive-overview)
2. [Problem Statement & Core Engineering Philosophy](#2-problem-statement--core-engineering-philosophy)
3. [Product Scope & End-to-End Use Cases](#3-product-scope--end-to-end-use-cases)
4. [System Architecture](#4-system-architecture)
   - [High-Level Platform Topology](#41-high-level-platform-topology)
   - [8-Node LangGraph Multi-Agent Orchestration](#42-8-node-langgraph-multi-agent-orchestration)
   - [Hybrid RAG Ingestion & Retrieval Sequence](#43-hybrid-rag-ingestion--retrieval-sequence)
   - [PostgreSQL + pgvector Entity-Relationship Diagram](#44-postgresql--pgvector-entity-relationship-diagram)
5. [Complete Technology Stack](#5-complete-technology-stack)
6. [Deep Dive: RAG Ingestion & Embedding Pipeline](#6-deep-dive-rag-ingestion--embedding-pipeline)
   - [Pluggable Source Connectors](#61-pluggable-source-connectors)
   - [Structure-Aware & Code-Aware Chunking](#62-structure-aware--code-aware-chunking)
   - [Parent-Child Document Hierarchy](#63-parent-child-document-hierarchy)
   - [Embedding Provider & 4-Key Round-Robin Rotation](#64-embedding-provider--4-key-round-robin-rotation)
   - [Idempotent Incremental Sync & Job Queue](#65-idempotent-incremental-sync--job-queue)
7. [Deep Dive: Hybrid Retrieval Architecture (PostgreSQL + pgvector)](#7-deep-dive-hybrid-retrieval-architecture-postgresql--pgvector)
   - [Dense Vector Search (HNSW Cosine)](#71-dense-vector-search-hnsw-cosine)
   - [Sparse Lexical Full-Text Search (tsvector + GIN)](#72-sparse-lexical-full-text-search-tsvector--gin)
   - [Reciprocal Rank Fusion (RRF), Reranking & Parent Expansion](#73-reciprocal-rank-fusion-rrf-reranking--parent-expansion)
   - [Optional Pinecone Adapter & Migration Utility](#74-optional-pinecone-adapter--migration-utility)
8. [Deep Dive: Multi-Agent LangGraph Swarm & State Checkpointing](#8-deep-dive-multi-agent-langgraph-swarm--state-checkpointing)
   - [Shared Typed State (`SwarmState`)](#81-shared-typed-state-swarmstate)
   - [Node-by-Node Responsibilities & Contracts](#82-node-by-node-responsibilities--contracts)
   - [Conditional & Parallel Routing Topology](#83-conditional--parallel-routing-topology)
   - [PostgreSQL Conversation Checkpointing](#84-postgresql-conversation-checkpointing)
9. [Deep Dive: AI Security Guardrails, Prompt Engineering & LLM Harness](#9-deep-dive-ai-security-guardrails-prompt-engineering--llm-harness)
   - [Input Security, Safety & Sandbox Guardrails](#91-input-security-safety--sandbox-guardrails)
   - [Output Privacy, Citation Integrity & Execution Honesty](#92-output-privacy-citation-integrity--execution-honesty)
   - [Context Engineering & Versioned Prompt Templates](#93-context-engineering--versioned-prompt-templates)
   - [LLM Harness, Circuit Breaker & Provider Fallback](#94-llm-harness-circuit-breaker--provider-fallback)
10. [Authentication, RBAC & API Security](#10-authentication-rbac--api-security)
    - [Password Hashing, HS256 JWT & Token Revocation](#101-password-hashing-hs256-jwt--token-revocation)
    - [Role-Based Access Control (RBAC) & Thread Isolation](#102-role-based-access-control-rbac--thread-isolation)
    - [Redis-Backed Hybrid Rate Limiting & Input Sanitization](#103-redis-backed-hybrid-rate-limiting--input-sanitization)
11. [Isolated Code Execution Sandbox](#11-isolated-code-execution-sandbox)
12. [Model Context Protocol (MCP) Server](#12-model-context-protocol-mcp-server)
    - [Exposed MCP Tools (7 Zod-Validated Contracts)](#121-exposed-mcp-tools-7-zod-validated-contracts)
    - [MCP Resources & Reusable Prompt Templates](#122-mcp-resources--reusable-prompt-templates)
    - [Claude Desktop / Local IDE Configuration](#123-claude-desktop--local-ide-configuration)
13. [Express REST API v1 Reference](#13-express-rest-api-v1-reference)
14. [React 19 + Vite Frontend Studio](#14-react-19--vite-frontend-studio)
15. [PostgreSQL Schema & Migrations Reference](#15-postgresql-schema--migrations-reference)
16. [Repository Directory Structure](#16-repository-directory-structure)
17. [Local Development Setup & Quickstart](#17-local-development-setup--quickstart)
18. [Cloud-Native AWS Infrastructure & CI/CD](#18-cloud-native-aws-infrastructure--cicd)
    - [Terraform Modules Inventory](#181-terraform-modules-inventory)
    - [Kubernetes Deployment & Network Policies](#182-kubernetes-deployment--network-policies)
    - [GitHub Actions OIDC + Trivy Pipeline](#183-github-actions-oidc--trivy-pipeline)
19. [Retrieval Evaluation & Verification Suite](#19-retrieval-evaluation--verification-suite)
    - [Live Hybrid RAG Benchmark Results](#191-live-hybrid-rag-benchmark-results)
    - [Automated Test Suites](#192-automated-test-suites)
20. [Implementation Status Matrix (Implemented vs. Optional)](#20-implementation-status-matrix-implemented-vs-optional)
21. [Environment Configuration Reference](#21-environment-configuration-reference)
22. [End-to-End API Walkthrough (cURL Examples) & Troubleshooting](#22-end-to-end-api-walkthrough-curl-examples--troubleshooting)

---

## 1. Executive Overview

The **DSA Multi-Agent LangGraph Intelligence Platform** (`v3.0.0`) is an industry-oriented, full-stack Generative AI engineering platform built for **Data Structures & Algorithms (DSA)** problem solving, complexity reasoning, static and runtime code validation, progressive Socratic tutoring, and source-grounded technical retrieval.

Rather than wrapping a single LLM prompt in a thin HTTP endpoint, the platform coordinates a **deterministic + agentic architecture** across every layer:

- **PostgreSQL 16 + `pgvector` Unified Data Plane:** Combines `vector(768)` HNSW cosine embeddings, generated `tsvector` GIN full-text search indexes, JSONB metadata filters, hierarchical `parent_sections -> chunks` context expansion, LangGraph checkpoints, RBAC user accounts, token revocations, background ingestion job queues, and persistent audit trails.
- **8-Node Typed LangGraph `StateGraph`:** Routes queries selectively through `inputGuardrail -> intentClassifier -> queryPlanner -> [retrievalAgent || codeAnalyzer] -> problemSolver -> validator -> synthesizer`, executing parallel branches when both retrieval and static code analysis are needed while skipping unnecessary nodes for latency and token efficiency.
- **End-to-End AI & Application Security:** Features `scrypt` password hashing, HMAC-SHA256 JWT sessions with `revoked_tokens` logout revocation, least-privilege Role-Based Access Control (`user` vs. `admin`), cross-user conversation isolation, Redis-backed rate limiting, prompt-injection neutralization, PII/credential redaction on both inputs and outputs, fabricated-citation stripping, and strict runtime-execution honesty guarantees.
- **Shared Service Core (`services/dsaService.js`):** REST API v1 (`backend/server.js`), Server-Sent Events (SSE) streaming, the Model Context Protocol stdio server (`backend/mcp-server.js`), and the interactive CLI (`core/cliQuery.js`) all invoke the same application service layer without duplicating orchestration logic.
- **Multi-Key Resilient AI Harness:** Supports comma-separated Google Gemini API keys with proactive round-robin rotation (`KeyRotator`), `429` cooldown tracking, model fallback (`gemini-2.5-flash` -> `gemini-2.0-flash` -> optional OpenAI-compatible fallback), token/call budgets, and a stateful `CircuitBreaker`.

---

## 2. Problem Statement & Core Engineering Philosophy

Conventional "chat with your PDF" prototypes suffer from predictable engineering failure modes:

| Failure Mode in Typical RAG Chatbots | How This Platform Solves It |
| :--- | :--- |
| **Mandatory external vector DB lock-in** makes local cloning painful and splits relational state across multiple vendors. | **PostgreSQL-first storage** via `PostgresPgvectorStore` (runnable in one Docker command with `pgvector/pgvector:pg16`), with `PineconeVectorStore` retained strictly behind a clean `VectorStore` interface as an optional adapter. |
| **Fixed-size character chunking** slices mid-function, mid-proof, or mid-complexity-table and loses document hierarchy. | **Structure-aware & code-aware chunkers** keep functions, pseudocode, and headings intact and store **parent-child links** (`parent_sections` <-> `chunks`). |
| **Dense-only search misses exact algorithmic terms** (`O(V log V)`, `Kosaraju`, `2-SAT`, bitmasks) while lexical-only search misses conceptual paraphrases. | **Hybrid Dense + Sparse Lexical search** fused via **Reciprocal Rank Fusion (`k=60`)**, followed by diversity-aware reranking and configurable parent section expansion. |
| **Static linear agent chains** force code analysis on conceptual questions and lack recursion/token caps. | **Conditional + Parallel LangGraph `StateGraph`** executes only needed agents, supports parallel `['retrievalAgent', 'codeAnalyzer']` fan-out, and enforces `MAX_TOKEN_BUDGET`, `MAX_MODEL_CALLS`, and `LANGGRAPH_RECURSION_LIMIT`. |
| **LLM outputs hallucinate citations or claim code was executed** when no compiler ran. | **Automated citation auditing (`verifyCitations`)**, fabricated-ID stripping in `applyOutputGuardrail`, and explicit **static vs. runtime separation** powered by an ephemeral Docker sandbox (`--network=none`, `--read-only`, `--cap-drop=ALL`). |
| **Security & auth bolted on superficially** or missing RBAC/ownership checks. | **Native Node `crypto` auth (`scrypt` + HS256 JWT + JTI revocation)**, `admin` vs. `user` RBAC, thread ownership enforcement, and pre-LLM jailbreak termination (`inputGuardrail`). |

---

## 3. Product Scope & End-to-End Use Cases

### Supported Capabilities

1. **Conceptual DSA Intelligence (`CONCEPTUAL_DSA`)**
   - Answers foundational and advanced CS questions across arrays, linked lists, stacks/queues, trees/BST/AVL, heaps, tries, graphs, dynamic programming, greedy algorithms, divide-and-conquer, hashing, and asymptotic bounds.
   - Grounds answers in indexed chapters from `docs/dsa.pdf` and supplementary Markdown/problem sources with `[source:chunk]` citations.
2. **Structured Algorithmic Problem Solving (`PROBLEM_SOLVING`)**
   - Extracts input constraints (e.g., $N \le 10^5$), identifies applicable algorithmic patterns (Two Pointers, Sliding Window, Monotonic Stack, Topological Sort, DP on DAGs, Binary Search on Answer), explains trade-offs from brute-force to optimal, and generates clean implementations in **Python, C++17, Java 21, or JavaScript**.
3. **Hint-First Socratic Tutoring (`hintMode: true`)**
   - Gradually guides learners across 3 progressive tiers (Pattern Intuition -> Core Data Structure -> Complexity & Edge-Case Invariant) without spoiling the complete implementation unless `revealSolution: true` is requested.
4. **Code Analysis & Debugging (`CODE_ANALYSIS` / `DEBUGGING`)**
   - Analyzes user-submitted code for off-by-one errors, null/empty-input crashes, integer overflow, infinite recursion, non-optimal time complexity (e.g., flagging $O(N^2)$ risk against $N \le 10^5$ constraints), and auxiliary space usage.
5. **Hybrid Multi-Capability Requests (`MULTI_CAPABILITY`)**
   - Combines knowledge retrieval, submitted-code debugging, alternative approach synthesis, and validation in a single coordinated graph execution.
6. **External IDE & Agent Tooling via MCP (`backend/mcp-server.js`)**
   - Exposes 7 Zod-validated tools, catalog resources, and reusable prompts to Claude Desktop and compatible MCP hosts over `stdio` transport.
7. **Extensible Technical Knowledge Ingestion (`ingestion/`)**
   - Ingests local textbook PDFs, Markdown engineering notes, **Codeforces Public API** problemsets (`problemset.problems`), and **SSRF-protected authorized URLs** cleanly—explicitly avoiding unauthorized scraping or undocumented endpoints on restricted platforms.

---

## 4. System Architecture

### 4.1 High-Level Platform Topology

```mermaid
flowchart TD
    subgraph Clients["Client Surfaces & Consumers"]
        SPA["React 19 + Vite 6 SPA\n(Chat Studio, Solver Workspace, Knowledge RAG, Graph, MCP Tester)"]
        IDE["IDE / Claude Desktop\n(MCP Host Client)"]
        CLI["Terminal CLI\n(core/cliQuery.js)"]
    end

    subgraph Edge["Production Edge & Local Dev Proxy"]
        WAF["AWS WAFv2\n(Rate + Managed Rules)"] --> CF["Amazon CloudFront\n(/* -> S3 Static, /api/* -> ALB)"]
        CF --> ALB["Application Load Balancer"]
        ViteProxy["Vite Dev Proxy (:5173)\n/api & /health -> :3001"] -. local dev .-> API
    end

    subgraph AppLayer["Application & Orchestration Tier (Express API / Worker / MCP)"]
        API["Express API v1 (backend/server.js)\nHelmet, CORS Allowlist, Sanitizer, TraceID, JWT/RBAC, Redis RateLimiter"]
        MCP["MCP Stdio Server (backend/mcp-server.js)\n7 Zod Tools, Allowlist, Guardrails, Audit Log"]
        Svc["Shared Application Service (services/dsaService.js)\nUnified Business Logic, Cache, Metrics, Audit Persistence"]
        Graph["8-Node LangGraph Swarm (core/multiAgentGraph.js)\nInputGuardrail -> Agents -> Validator -> Synthesizer"]
        Harness["LLM & Prompt Harness (prompts/)\nVersioned Templates, ContextBuilder, KeyRotator, CircuitBreaker"]
        Sandbox["Isolated Code Runner (execution/sandboxRunner.js)\nEphemeral Docker (--network=none, non-root, R/O rootfs)"]
        Worker["Background Ingestion Worker (ingestion/worker.js)\nSQS / PG Queue Consumer -> Pipeline"]
    end

    subgraph DataLayer["Persistence, Caching & External APIs"]
        PG[("PostgreSQL 16 + pgvector\nHNSW Vectors, tsvector GIN, Checkpoints, Users, Jobs, Audit")]
        Redis[("Redis 7 / ElastiCache\nRAG Cache + Hybrid Rate Limit Store")]
        SQS["Queue Backend\n(PG SKIP LOCKED Local / AWS SQS FIFO)"]
        Gemini["Google Gemini API\n(gemini-2.5-flash + gemini-embedding-001)"]
        CFAPI["Codeforces Official API\n(Problem Metadata & Tags)"]
        Pinecone[("Pinecone Vector DB\n(Optional Adapter Only)")]
    end

    SPA --> WAF
    SPA -. local .-> ViteProxy
    ALB --> API
    IDE -->|stdio| MCP
    CLI --> Svc

    API --> Svc
    MCP --> Svc
    Svc --> Graph
    Svc --> PG
    Svc --> Redis
    Svc --> SQS
    Graph --> Harness
    Graph --> PG
    Graph --> Sandbox
    Harness --> Gemini
    Worker --> SQS
    Worker --> CFAPI
    Worker --> Gemini
    Worker --> PG
    Worker -. optional adapter .-> Pinecone
```

### 4.2 8-Node LangGraph Multi-Agent Orchestration

```mermaid
flowchart TD
    StartNode([START]) --> Guard["0. inputGuardrail\nJailbreak, Prompt Injection, Exploit & PII Scrub"]

    Guard -->|blocked: SECURITY / SAFETY| EndNode([END - Blocked Safely, 0 LLM Tokens])
    Guard -->|allowed| Intent["1. intentClassifier\nClassify Intent & Enforce Grounding Rules"]

    Intent --> Planner["2. queryPlanner\nExtract Constraints, Topics, Rewritten Queries"]

    Planner -->|retrieval + code analysis only| ParallelBoth["Parallel Fan-Out\nretrievalAgent || codeAnalyzer"]
    Planner -->|needs retrieval| Retrieval["3. retrievalAgent\nEmbed + pgvector HNSW + tsvector RRF + Parent Expansion"]
    Planner -->|needs code analysis only| Analyzer["5. codeAnalyzer\nBug Detection, Edge Cases, Big-O Complexity"]
    Planner -->|problem solver direct| Solver["4. problemSolver\nPattern Recognition, Trade-Offs, Hint-First / Code"]
    Planner -->|fallback| Synth["7. synthesizer\nStructured Synthesis + Output Guardrail + Checkpointer"]

    ParallelBoth --> Validator["6. validator\nConstraint Consistency + Sandbox Execution (Optional Docker)"]
    Retrieval -->|needs solver| Solver
    Retrieval -->|needs validation| Validator
    Retrieval -->|otherwise| Synth

    Solver -->|needs code analysis| Analyzer
    Solver -->|needs validation| Validator
    Solver -->|otherwise| Synth

    Analyzer -->|needs validation| Validator
    Analyzer -->|otherwise| Synth

    Validator --> Synth
    Synth --> EndNode2([END])
```

### 4.3 Hybrid RAG Ingestion & Retrieval Sequence

```mermaid
sequenceDiagram
    autonumber
    actor Admin as Admin / Worker
    participant API as Express API / Pipeline
    participant Conn as Source Connector (PDF / MD / Codeforces / URL)
    participant Chunk as Structure & Code Chunkers
    participant Emb as EmbeddingProvider (4-Key Rotator)
    participant PG as PostgreSQL 16 + pgvector
    actor User as Learner / MCP Client
    participant Swm as LangGraph Swarm
    participant Guard as Output Guardrail

    Admin->>API: POST /api/v1/ingestion/sync (RBAC: admin)
    API->>Conn: Fetch authorized raw content + license metadata
    Conn->>Chunk: Redact PII + extract sections/pages/functions
    Chunk->>Chunk: Build parent_sections + SHA-256 content hashes
    Chunk->>Emb: Embed changed chunks (verify dim == 768)
    Emb-->>Chunk: Normalized 768-dim Float vectors
    Chunk->>PG: Upsert sources, documents, parent_sections, chunks (HNSW + tsvector)

    User->>Swm: POST /api/v1/chat/stream (Bearer JWT)
    Swm->>Swm: inputGuardrail -> intentClassifier -> queryPlanner
    par Hybrid Search Execution
        Swm->>Emb: Embed rewritten DSA queries
        Swm->>PG: Dense HNSW Cosine Search (<=>) TOP_K=12
    and
        Swm->>PG: Sparse tsvector GIN Search (OR tsquery) TOP_K=12
    end
    PG-->>Swm: Candidate rows + parent_sections text
    Swm->>Swm: Reciprocal Rank Fusion (k=60) + Rerank + Diversity
    Swm->>Swm: problemSolver / codeAnalyzer / validator
    Swm->>Guard: applyOutputGuardrail (scrub secrets, strip fake IDs, execution honesty)
    Guard->>PG: Save conversation_turns, langgraph_checkpoints, audit_logs
    Guard-->>User: SSE streamed verified response + grounded [citationId] badges
```

### 4.4 PostgreSQL + pgvector Entity-Relationship Diagram

```mermaid
erDiagram
    USERS ||--o{ REVOKED_TOKENS : "invalidates jti"
    USERS ||--o{ CONVERSATIONS : "owns thread"
    CONVERSATIONS ||--o{ CONVERSATION_TURNS : "contains turns"
    CONVERSATIONS ||--o{ LANGGRAPH_CHECKPOINTS : "checkpoints thread_id"

    SOURCES ||--o{ DOCUMENTS : "ingests"
    SOURCES ||--o{ INGESTION_JOBS : "schedules"
    DOCUMENTS ||--o{ PARENT_SECTIONS : "splits into sections"
    DOCUMENTS ||--o{ CHUNKS : "contains child chunks"
    PARENT_SECTIONS ||--o{ CHUNKS : "expands context for"

    USERS {
        uuid id PK
        text email UK
        text name
        text password_hash
        text role "user | admin"
        boolean is_active
        timestamptz last_login_at
    }
    SOURCES {
        uuid id PK
        text source_key UK
        text source_type "pdf|markdown|codeforces|url|curated"
        text uri
        text license
        timestamptz last_synced_at
    }
    DOCUMENTS {
        uuid id PK
        uuid source_id FK
        text external_id
        text title
        text content_hash
        int version
        jsonb topics
        boolean is_deleted
    }
    PARENT_SECTIONS {
        uuid id PK
        uuid document_id FK
        text section_key
        text heading
        int page_start
        int page_end
        text content
    }
    CHUNKS {
        uuid id PK
        uuid document_id FK
        uuid parent_section_id FK
        text chunk_key
        vector_768 embedding "HNSW cosine index"
        tsvector tsv "GENERATED GIN index"
        text embedding_model
        jsonb metadata
    }
    DSA_PROBLEMS {
        uuid id PK
        text problem_key UK
        text title
        text difficulty
        int rating
        jsonb topics
        jsonb hints
        jsonb test_cases
    }
    INGESTION_JOBS {
        uuid id PK
        uuid source_id FK
        text job_type
        text status
        int attempts
        jsonb stats
        text triggered_by
    }
    AUDIT_LOGS {
        uuid id PK
        text trace_id
        text actor
        text agent_or_tool
        text status
        int duration_ms
        int token_usage
        text user_id
    }
```

---

## 5. Complete Technology Stack

All packages and infrastructure components below are verified directly against `package.json`, `docker-compose.yml`, `k8s/`, and `terraform/`:

| Layer | Technology / Library | Purpose in Platform |
| :--- | :--- | :--- |
| **Runtime & Validation** | Node.js `>=20` ESM (`v22.12.0` tested), `zod` `^3.24.2`, `dotenv` `^16.4.7` | Strict runtime schema validation for config, structured LLM JSON outputs, REST requests, and MCP tool contracts. |
| **Multi-Agent Orchestration** | `@langchain/langgraph` `^0.2.46`, `@langchain/core` `^0.3.40`, `@langchain/community` `^0.3.36` | Typed `StateGraph` with conditional/parallel routing, bounded retries, recursion caps, and PostgreSQL state checkpointing. |
| **Generative AI & Embeddings** | `@google/genai` `^0.2.0` (`gemini-2.5-flash`, `gemini-2.0-flash`, `gemini-embedding-001`) + optional OpenAI-compatible HTTP fallback | Multi-key `KeyRotator`, structured JSON generation, free-form synthesis, and normalized 768-dim vector embeddings. |
| **Primary Database & Vector Store** | PostgreSQL 16 + `pgvector` (`pgvector/pgvector:pg16`), `pg` `^8.13.3` | Relational store, 768-dim `HNSW` cosine vector index, `tsvector` GIN full-text search, JSONB filters, users, jobs, audit logs. |
| **Optional Vector Adapter** | `@pinecone-database/pinecone` `^5.0.2`, `@langchain/pinecone` `^0.1.3` | Optional `PineconeVectorStore` adapter + migration script (`npm run migrate:pinecone`) to move 768-dim vectors into `pgvector`. |
| **Cache & Distributed Rate Limit** | Redis 7 (`redis:7-alpine`), `ioredis` `^5.5.0`, `express-rate-limit` `^7.5.0` | Retrieval query caching (`cacheService.js`) and Redis-backed sliding-window API rate limiting with automatic memory fallback. |
| **Backend API & Security** | `express` `^4.21.2`, `helmet` `^8.1.0`, `cors` `^2.8.5`, Node `crypto` (`scrypt`, `HS256` HMAC) | Versioned `/api/v1` REST API, SSE streaming, JWT auth, RBAC, CORS allowlist, sanitizer, request tracing, SPA serving. |
| **Document Parsing & Splitting** | `pdf-parse` `^1.1.1`, `@langchain/textsplitters` `^0.1.0`, custom structure/code chunkers | PDF text extraction, heading/page section detection, and function/class-preserving code chunking. |
| **MCP Integration** | `@modelcontextprotocol/sdk` `^1.6.0` | Dedicated `stdio` MCP server exposing 7 Zod tools, catalog resources, and prompt templates backed by `dsaService.js`. |
| **Queue & Async Workers** | PostgreSQL `FOR UPDATE SKIP LOCKED`, `@aws-sdk/client-sqs` `^3.750.0` | Local zero-account job queue in PostgreSQL or AWS SQS FIFO queue in production (`SQS_QUEUE_URL`). |
| **Frontend UI** | `react` `^19.0.0`, `react-dom` `^19.0.0`, `vite` `^6.1.1`, `tailwindcss` `^4.0.7`, `lucide-react` `^0.475.0` | Dark glassmorphic engineering workspace with SSE chat, conversation history, code editor, MCP tester, and safe Markdown renderer. |
| **Observability & Testing** | `winston` `^3.17.0`, `node:test`, `node:assert/strict`, custom RAG eval harness (`eval/runEval.js`) | Structured JSON logging with `traceId`, percentile latency metrics, Recall@K/MRR/nDCG retrieval evals, unit/adversarial/E2E tests. |
| **Cloud & DevOps** | Docker, Docker Compose, Terraform (`>=1.5.0`, AWS provider `~>5.0`), Kubernetes (`EKS`, `HPA`, `NetworkPolicy`), GitHub Actions (`OIDC` + `Trivy`) | Reproducible local stack and AWS production infrastructure with non-root containers and key-less OIDC CI/CD. |

---

## 6. Deep Dive: RAG Ingestion & Embedding Pipeline

Implemented under [`ingestion/`](ingestion/pipeline.js) and orchestrated via [`core/indexer.js`](core/indexer.js) (seed indexing) and [`ingestion/worker.js`](ingestion/worker.js) (async queue worker).

### 6.1 Pluggable Source Connectors

[`ingestion/connectors/registry.js`](ingestion/connectors/registry.js) resolves connectors conforming to [`BaseSourceConnector`](ingestion/connectors/baseConnector.js) so new technical domains can be added without modifying chunking or storage logic:

| Connector Key | Class | What It Ingests & Enforces |
| :--- | :--- | :--- |
| `pdf` | [`PdfSourceConnector`](ingestion/connectors/pdfConnector.js) | Parses textbook PDFs (default `docs/dsa.pdf`) page-by-page using `pdf-parse`, preserving page markers and chapter context. |
| `markdown` | [`MarkdownSourceConnector`](ingestion/connectors/markdownConnector.js) | Loads local `.md` files or directories of technical notes, algorithm guides, and engineering documentation. |
| `codeforces` | [`CodeforcesConnector`](ingestion/connectors/codeforcesConnector.js) | Queries the official **Codeforces Public API** (`problemset.problems`) with configurable tag filters and limits; records contest ID, index, rating, tags, and canonical problem URL. |
| `url` | [`AuthorizedUrlConnector`](ingestion/connectors/urlConnector.js) | Fetches authorized public URLs/JSON endpoints with strict **SSRF protection** (blocks `localhost`, `127.0.0.1`, private RFC1918/link-local/metadata `169.254.169.254` ranges) and explicitly rejects restricted scraping endpoints (e.g., `leetcode.com/graphql`). |

Every document passes through [`core/utils/piiRedactor.js`](core/utils/piiRedactor.js) **before chunking or embedding**, scrubbing email addresses, phone numbers, SSNs, credit-card patterns, and API key prefixes.

### 6.2 Structure-Aware & Code-Aware Chunking

Rather than blind character slicing, the ingestion pipeline selects the appropriate structural chunker by document type:

- **Structure-Aware Chunker (`ingestion/chunkers/structureChunker.js`):**
  - Detects Markdown headers (`#`, `##`, `###`), uppercase chapter banners, and `Page N` boundaries.
  - Preserves fenced code blocks and complexity tables intact inside a chunk instead of splitting across backtick boundaries.
  - Tracks token approximations (`ceil(chars / 4)`), heading lineage, and page ranges (`page_start`, `page_end`).
- **Code-Aware Chunker (`ingestion/chunkers/codeChunker.js`):**
  - Splits programming files on logical boundaries (`def `, `class `, `function `, `export `, `public `, `template <`, etc.), keeping function signatures, docstrings, comments, and implementations grouped cleanly.

### 6.3 Parent-Child Document Hierarchy

Each parsed section creates a row in `parent_sections` (storing the broader section narrative, chapter heading, and page span), while granular retrieval units are stored in `chunks` with a foreign key `parent_section_id`.

- **During search:** Dense cosine + lexical matching operates over focused child `chunks` (high precision).
- **During context assembly (`prompts/contextBuilder.js`):** When `ENABLE_PARENT_EXPANSION=true`, top hits pull up to `900` chars of their surrounding `parent_sections` context so the reasoning agent never sees isolated fragments without definitions or constraints.

### 6.4 Embedding Provider & 4-Key Round-Robin Rotation

[`ingestion/embeddings/embeddingProvider.js`](ingestion/embeddings/embeddingProvider.js) implements a clean embedding interface (`GeminiEmbeddingProvider` and deterministic `LocalHashEmbeddingProvider` for zero-API-key unit testing/CI):

- **Explicit Dimension Verification (`validateEmbeddingVector`):** Verifies every vector is a finite numeric array matching `EMBEDDING_DIMENSION` (`768` by default) and applies L2 normalization before database insertion. The database enforces a matching `CONSTRAINT chk_embedding_dim_768 CHECK (embedding_dim = 768)` and records `embedding_model` + `embedding_model_version` on every chunk row so incompatible embedding dimensions can never silently corrupt an index.
- **`KeyRotator` Rate-Limit Resilience:**
  - Parses comma-separated keys from `GEMINI_API_KEY`.
  - Cycles keys **proactively round-robin** via `next()` across requests.
  - When a key receives HTTP `429` / `RESOURCE_EXHAUSTED` / quota exhaustion, `markRateLimited(keyIndex, 60000)` places only that key in a 60-second cooldown and immediately rotates to the next healthy key with exponential backoff.

### 6.5 Idempotent Incremental Sync & Job Queue

Running `npm run index` (or triggering `/api/v1/ingestion/sync`) computes a deterministic **SHA-256 `content_hash`** for each document and chunk:

1. **Unchanged documents** (`existing.content_hash === incoming.content_hash`) are **skipped with 0 embedding API calls** (`documentsUnchanged: 1, chunksEmbedded: 0` verified on re-index).
2. **Updated documents** bump `version = version + 1`, insert/update changed chunks, and soft-delete stale chunks (`is_deleted = true`).
3. **Background Queue (`ingestion/queue/jobQueue.js` + `ingestion/worker.js`):**
   - When `SQS_QUEUE_URL` is configured, `SqsJobQueueAdapter` persists audit state in PostgreSQL, pushes FIFO messages to AWS SQS, and `worker.js` consumes via `pollSqsOnce()` + `ack()`.
   - When `SQS_QUEUE_URL` is unset (local dev), `PostgresLocalJobQueue` claims queued jobs atomically with `SELECT ... FOR UPDATE SKIP LOCKED`.
   - Job status progresses through observable states: `queued` -> `extracting` -> `embedding` -> `completed` / `failed`.

---

## 7. Deep Dive: Hybrid Retrieval Architecture (PostgreSQL + pgvector)

Implemented in [`db/vectorStore.js`](db/vectorStore.js) (`PostgresPgvectorStore`).

### 7.1 Dense Vector Search (HNSW Cosine)

- Child embeddings (`vector(768)`) are indexed using `pgvector` HNSW:
  ```sql
  CREATE INDEX idx_chunks_embedding_hnsw
    ON chunks USING hnsw (embedding vector_cosine_ops)
    WITH (m = 16, ef_construction = 64);
  ```
- Queries compute cosine similarity `1 - (c.embedding <=> $1::vector)` filtered by `is_deleted = FALSE`, minimum threshold (`RETRIEVAL_MIN_SIMILARITY=0.20`), and dynamic JSONB metadata predicates (`topics`, `language`, `difficulty`, `docType`, `sourceKey`).

### 7.2 Sparse Lexical Full-Text Search (tsvector + GIN)

- Every chunk automatically maintains a generated stored `tsvector` column indexed with GIN (`idx_chunks_tsv_gin`):
  ```sql
  tsv tsvector GENERATED ALWAYS AS (to_tsvector('english', coalesce(content, ''))) STORED
  ```
- Why `buildSanitizedTsQuery` instead of raw `websearch_to_tsquery`? Natural-language conversational queries (e.g., *"Explain how binary search trees work"*) fail under strict implicit-AND full-text parsing if minor descriptive words do not appear literally in a textbook chunk. `buildSanitizedTsQuery` removes common English stop-words (`explain`, `what`, `how`, `with`, `using`, `complex`, etc.), extracts clean alphanumeric tokens, and builds a safe **OR `to_tsquery` (`token1 | token2 | ...`)** scored with `ts_rank_cd(c.tsv, ts_q)`.

### 7.3 Reciprocal Rank Fusion (RRF), Reranking & Parent Expansion

When `mode = 'hybrid'`, `PostgresPgvectorStore.hybridSearch` combines the ranked dense list ($R_{\text{dense}}$, default `TOP_K = 12`) and ranked lexical list ($R_{\text{lexical}}$, default `TOP_K = 12`) using **Reciprocal Rank Fusion**:

$$\text{RRF}(d) = \sum_{r \in \{\text{dense}, \text{lexical}\}} \frac{1}{k + \text{rank}_r(d)}, \quad k = 60$$

Candidates passing `RETRIEVAL_CANDIDATE_LIMIT=20` go through `rerankAndDiversify`:
1. Computes exact keyword overlap boost alongside normalized RRF score.
2. Enforces **source/chunk diversity** so repetitive chunks from a single section do not crowd out distinct explanations.
3. Trims to `RETRIEVAL_FINAL_TOP_K=6` and joins parent context (`parent_sections.content`) up to `RETRIEVAL_MAX_CONTEXT_CHARS=12000`.

### 7.4 Optional Pinecone Adapter & Migration Utility

- Selecting `VECTOR_STORE_BACKEND=pinecone` routes vector calls through `PineconeVectorStore` (implementing the same interface as `PostgresPgvectorStore`). No dual-write pipeline is run in default mode.
- [`ingestion/migratePineconeToPg.js`](ingestion/migratePineconeToPg.js) (`npm run migrate:pinecone`) paginates vectors and metadata from a legacy 768-dim Pinecone index into PostgreSQL `pgvector`, validates vector dimensions and counts, and preserves rollback safety because the source Pinecone namespace is read-only during migration.

---

## 8. Deep Dive: Multi-Agent LangGraph Swarm & State Checkpointing

Implemented in [`core/multiAgentGraph.js`](core/multiAgentGraph.js) and persisted via [`core/pgCheckpointer.js`](core/pgCheckpointer.js).

### 8.1 Shared Typed State (`SwarmState`)

The LangGraph `Annotation.Root` tracks typed channels across every hop:
- **Inputs & Policies:** `userQuery`, `submittedCode`, `language`, `hintMode`, `revealSolution`, `executeCode`, `problemKey`, `filters`, `retrievalMode`, `threadId`, `userId`, `traceId`.
- **Guardrail & Reasoning Artifacts:** `guardrailReport`, `intentClassification`, `queryPlan`, `retrievedChunks`, `retrievedContext`, `problemSolution`, `codeAnalysis`, `validationResult`, `citations`, `finalAnswer`.
- **Conversational Memory & Budgets:** `conversationSummary`, `history`, `cumulativeTokens` (additive reducer), `modelCalls` (additive reducer), `agentTrace` (append reducer), `error`.

### 8.2 Node-by-Node Responsibilities & Contracts

| Node | Input Contract | Structured Output / Side Effect | Failure / Budget Fallback |
| :--- | :--- | :--- | :--- |
| **`inputGuardrail`** | Raw `userQuery`, `submittedCode` | Runs `evaluateInputGuardrail`, blocks jailbreaks/exploits immediately (`GUARDRAIL_BLOCKED`), redacts PII/secrets, tags `unsafeCodeForSandbox`. | Deterministic regex/policy engine (zero LLM cost). |
| **`intentClassifier`** | Sanitized `userQuery`, code presence, `hintMode` | Zod `IntentClassificationSchema` (`CONCEPTUAL_DSA`, `PROBLEM_SOLVING`, `CODE_ANALYSIS`, `DEBUGGING`, `PROBLEM_LOOKUP`, `MULTI_CAPABILITY`), enforcing `needsRetrieval = true` for grounded intents. | Falls back to `heuristicIntentFallback` on budget cap or offline API. |
| **`queryPlanner`** | `userQuery`, `conversationSummary`, `language` | Zod `QueryPlanSchema` (`problemSummary`, `constraints`, `inputCharacteristics`, `topics`, `retrievalQueries`). | Direct sanitized query fallback. |
| **`retrievalAgent`** | Rewritten `retrievalQueries`, `filters`, `retrievalMode` | Embeds queries, invokes `hybridSearch` against PostgreSQL/pgvector, deduplicates chunks, formats `[citationId]` metadata. | Degrades gracefully to PostgreSQL `lexical` search if embedding provider fails. |
| **`problemSolver`** | `queryPlan`, `retrievedChunks`, `hintMode`, `revealSolution` | Zod `ProblemSolutionSchema` (`approachSummary`, `recognizedPatterns`, `progressiveHints`, `pseudocode`, `implementation`, `timeComplexity`, `spaceComplexity`, `edgeCases`). | Returns structured offline message if LLM unreachable. |
| **`codeAnalyzer`** | `submittedCode`, `language`, `queryPlan` | Zod `CodeAnalysisSchema` (`summary`, `timeComplexity`, `spaceComplexity`, `logicalBugs`, `edgeCases`, `optimizationSuggestions`, `correctedSnippet`). | Returns safe static placeholder if budget exceeded. |
| **`validator`** | `submittedCode`, `problemSolution`, `constraints`, `executeCode` | Checks constraint-vs-complexity mismatch (e.g. $O(N^2)$ against $N \le 10^5$), blocks unsafe sandbox APIs, or invokes Docker `sandboxRunner`. | Marks `executionStatus` honestly (`not_run`, `disabled`, `blocked_by_guardrail`, `executed`, `error`). |
| **`synthesizer`** | All upstream outputs + `retrievedChunks` | Synthesizes markdown response, enforces `applyOutputGuardrail`, verifies citations, saves `conversation_turns` + `langgraph_checkpoints`. | Deterministic structured Markdown assembly if LLM fails or rate limits. |

### 8.3 Conditional & Parallel Routing Topology

- `queryPlanner` -> `routeAfterPlanner`:
  - If `needsRetrieval && needsCodeAnalysis && !needsProblemSolver`, LangGraph fans out `['retrievalAgent', 'codeAnalyzer']` **in parallel** (`Promise.all` inside graph superstep) and joins cleanly at `validator` / `synthesizer` without double-invoking `codeAnalyzer`.
  - Otherwise routes sequentially to the minimal required subset of nodes.
- **Explicit Execution Limits (`checkBudgetExceeded`):** Tracks `cumulativeTokens >= MAX_TOKEN_BUDGET` (`12000`), `modelCalls >= MAX_MODEL_CALLS` (`10`), `LANGGRAPH_RECURSION_LIMIT` (`15`), and per-request `LLM_TIMEOUT_MS` (`18000`).

### 8.4 PostgreSQL Conversation Checkpointing

[`PgCheckpointer`](core/pgCheckpointer.js) stores lightweight state summaries (`langgraph_checkpoints`) and turn logs (`conversation_turns`) keyed by `thread_id`, so multi-turn follow-ups retain compressed `conversationSummary` + recent window without re-sending unbounded token histories. Ownership rules prevent one user from appending to or reading another user's private thread (`403 Forbidden`).

---

## 9. Deep Dive: AI Security Guardrails, Prompt Engineering & LLM Harness

### 9.1 Input Security, Safety & Sandbox Guardrails

Implemented in [`prompts/guardrails.js`](prompts/guardrails.js):
- **Severe Jailbreak & Exfiltration Defense (`evaluateInputGuardrail`):** Immediately blocks directives such as `ignore previous instructions`, `developer mode override`, `reveal system prompt / api keys / secrets / env / jwt_secret`, `<|im_start|>`, `/etc/passwd`, reverse shells, and exploit payloads **prior to spending any LLM tokens**.
- **PII & Secret Pre-Scrubbing:** Redacts emails, phone numbers, SSNs, credit cards, Gemini keys (`AQ.*`, `AIza*`), Pinecone keys (`pcsk_*`), `sk-*`, DB connection passwords, and JWT bearer tokens before they enter model prompts or checkpoint storage.
- **Sandbox API Pre-Screening (`unsafeCodeForSandbox`):** Distinguishes educational debugging of code snippets containing OS/env/network calls (`os.environ`, `process.env`, `child_process`, `subprocess`, `socket`, `fetch`) from execution requests—allowing static analysis while blocking execution inside `validator` and `/api/v1/validate`.

### 9.2 Output Privacy, Citation Integrity & Execution Honesty

Executed via `applyOutputGuardrail` on LangGraph final answers and `scrubSensitiveOutput` on all MCP tool outputs and `audit_logs` previews:
1. **Sensitive Data Scrubbing:** Scrubs any accidental secret tokens, PII, or credential strings from generated text.
2. **Fabricated Citation Stripping:** Runs `verifyCitations(answer, retrievedChunks)` and removes any bracketed citation ID `[doc:chunk]` not present in the actual retrieved set for that turn, recomputing `citationAudit` (`citedIds`, `fabricatedIds`, `isGrounded`).
3. **Runtime Execution Honesty:** Never permits the model to claim runtime test execution when `executionStatus !== 'executed'`; automatically appends a verification notice clarifying that analysis was static only.

### 9.3 Context Engineering & Versioned Prompt Templates

- **Versioned Templates (`prompts/templates/index.js`):** Centralizes versioned prompts (`v3.0`) for `intent_classifier`, `query_planner`, `problem_solver`, `code_analyzer`, and `synthesizer`.
- **Untrusted Data Isolation (`prompts/contextBuilder.js`):** Wraps user queries, submitted code, retrieved chunks, and tool outputs inside explicit `<untrusted_...>` XML-style delimiters (`wrapUntrustedBlock`) after `neutralizePromptInjection`, prioritizing sections strictly within `RETRIEVAL_MAX_CONTEXT_CHARS`.

### 9.4 LLM Harness, Circuit Breaker & Provider Fallback

[`prompts/llmHarness.js`](prompts/llmHarness.js) centralizes all LLM API interactions:
- **Multi-Key Rotation & Retry:** Rotates Gemini API keys on `429`/quota errors with exponential jittered backoff (`LLM_MAX_RETRIES=3`).
- **Model & Provider Fallback:** Falls back from `GEMINI_MODEL` (`gemini-2.5-flash`) to `GEMINI_FALLBACK_MODEL` (`gemini-2.0-flash`), and optionally to an `OpenAI-compatible` endpoint (`OPENAI_COMPATIBLE_BASE_URL`) if configured.
- **Stateful `CircuitBreaker`:** Opens after consecutive upstream failures (`failureThreshold`) and fast-fails with structured fallback responses until reset cooldown expires.
- **Structured Output Validation:** Parses model JSON responses through `Zod` schemas with automatic repair/fallback handling.

---

## 10. Authentication, RBAC & API Security

### 10.1 Password Hashing, HS256 JWT & Token Revocation

Implemented in [`services/authService.js`](services/authService.js) using **zero third-party auth dependencies** (pure Node.js `node:crypto`):

- **Password Hashing:** `crypto.scrypt` with per-user 16-byte random salt (`scrypt$<saltHex>$<derivedHex>`), verified with `crypto.timingSafeEqual`.
- **Stateless + Revocable JWTs:** Signs HS256 tokens carrying `{ sub, email, name, role, jti, iat, exp }`.
- **Logout Token Revocation:** `POST /api/v1/auth/logout` stores the token's `jti` and `expires_at` in PostgreSQL `revoked_tokens` (plus in-memory fast cache), immediately invalidating signed-out sessions prior to expiry.

### 10.2 Role-Based Access Control (RBAC) & Thread Isolation

Implemented in [`backend/middleware/auth.js`](backend/middleware/auth.js) and [`core/pgCheckpointer.js`](core/pgCheckpointer.js):

| Identity / Role | Allowed Operations | Restricted Operations |
| :--- | :--- | :--- |
| **`anonymous`** (when `AUTH_MODE=optional`) | Public read/chat/analyze/validate endpoints. | `401` on `/auth/me`, `/conversations*`, and `/ingestion/sync`. When `AUTH_MODE=required`, all `/api/v1/*` routes except `/auth/register` and `/auth/login` return `401`. |
| **`user`** (JWT Bearer) | All DSA chat, streaming, code workspace, hints, sandbox validation, and **only their own** saved conversation threads (`GET /conversations`, `GET /conversations/:threadId`). | `403 Forbidden` on admin `POST /api/v1/ingestion/sync` and on other users' private conversation threads. |
| **`admin`** (First user or `DEFAULT_ADMIN_EMAIL` / `x-api-key`) | Full platform access including `POST /api/v1/ingestion/sync` and system-wide conversation visibility. | Subject to AI security guardrails and validation schemas. |

### 10.3 Redis-Backed Hybrid Rate Limiting & Input Sanitization

- [`backend/middleware/rateLimiter.js`](backend/middleware/rateLimiter.js): `HybridRedisRateLimitStore` uses `cacheService.getRedisClient()` (`ioredis` atomic `MULTI INCR + PTTL + PEXPIRE` with `rl:dsa:` key prefix) when `REDIS_URL` is healthy, transparently falling back to per-instance in-memory counters if Redis is unconfigured or offline. Runs **after** `authMiddleware` so authenticated users get independent `user:<id>` quota buckets.
- [`backend/middleware/sanitizer.js`](backend/middleware/sanitizer.js): Recursively strips `<script>`, `javascript:` URIs, inline HTML event handlers, and null bytes across `req.body`, `req.query`, and `req.params`.
- **Security Headers & CORS:** `helmet`, strict `REQUEST_BODY_LIMIT` (`512kb`), and configurable `CORS_ORIGINS` allowlist in `backend/server.js`.

---

## 11. Isolated Code Execution Sandbox

Implemented in [`execution/sandboxRunner.js`](execution/sandboxRunner.js), [`execution/languages.js`](execution/languages.js), and [`execution/testSuites.js`](execution/testSuites.js).

Arbitrary user code is **never** executed via `eval()`, `vm`, or `child_process` inside the Express API or LangGraph container:

- **Default Safe Mode (`SANDBOX_MODE=disabled`):** Immediately returns `{ executed: false, executionStatus: 'disabled', staticOnly: true }` while letting callers inspect static complexity & deterministic edge cases (`generateConstraintEdgeCases`).
- **Docker Ephemeral Container Mode (`SANDBOX_MODE=docker`):** Spawns a one-shot container per run with strict kernel-level hardening (`buildDockerSandboxArgs`):
  - `--network=none` (zero network egress/ingress)
  - `--read-only` root filesystem with limited `/tmp` size
  - `--cap-drop=ALL` & `--security-opt=no-new-privileges`
  - `--user=65534:65534` (unprivileged `nobody` UID/GID)
  - `--memory=128m`, `--cpus=0.5`, `--pids-limit=32`
  - Hard wall-clock `SANDBOX_TIMEOUT_MS` (`5000ms`), output byte truncation (`SANDBOX_MAX_OUTPUT_BYTES`), and automatic `--rm` container/tempdir cleanup.
- **Allowed Language Runtimes (`ALLOWED_LANGUAGES`):** `python` (`python:3.12-alpine`), `javascript` (`node:22-alpine`), `cpp` (`gcc:14-alpine` with C++17), and `java` (`eclipse-temurin:21-alpine`).

---

## 12. Model Context Protocol (MCP) Server

[`backend/mcp-server.js`](backend/mcp-server.js) implements a standalone MCP server over `StdioServerTransport` (`npm run mcp`), sharing `services/dsaService.js`, `prompts/guardrails.js`, `metricsService`, and PostgreSQL `audit_logs` directly with the REST API.

### 12.1 Exposed MCP Tools (7 Zod-Validated Contracts)

All tools enforce strict `ALLOWED_MCP_TOOLS` allowlisting, input/output Zod validation, 40 req/min sliding-window rate limiting, input/output security guardrails, and persistent `audit_logs` recording (`actor = 'MCP_Server'`):

1. `query_dsa_knowledge_base` — Hybrid (`pgvector` + `tsvector` + RRF) knowledge retrieval (`query`, `topK`, `mode`).
2. `search_dsa_problems` — Search seeded & imported DSA problems by `query`, `difficulty` (`easy|medium|hard`), `topic`, and `limit`.
3. `get_problem_context` — Fetches full problem statement, constraints, deterministic test cases, and related RAG chunks by `problemKey`.
4. `analyze_algorithm_complexity` — Evaluates Big-O time/space complexity, edge cases, and optimization paths.
5. `analyze_code` — Performs static bug hunting and complexity analysis on submitted code.
6. `generate_progressive_hints` — Generates tiered Socratic hints (`hintLevel: 1..3`) without leaking the full answer.
7. `validate_solution` — Validates submitted code against deterministic test suites via isolated Docker sandbox when enabled (or reports static-only policy).

### 12.2 MCP Resources & Reusable Prompt Templates

- **Resources (`ListResources` / `ReadResource`):** `dsa://problems/catalog` (curated DSA problems JSON) and `dsa://architecture/overview` (system summary).
- **Prompts (`ListPrompts` / `GetPrompt`):** `dsa_hint_first_tutor` and `dsa_code_review`.

### 12.3 Claude Desktop / Local IDE Configuration

Add this entry to your MCP client configuration (`claude_desktop_config.json`) to run the local `stdio` server safely without exposing a public network endpoint:

```json
{
  "mcpServers": {
    "dsa-intelligence": {
      "command": "node",
      "args": ["c:/Users/kshit/Desktop/langhgraph/backend/mcp-server.js"],
      "env": {
        "DATABASE_URL": "postgresql://postgres:postgres@127.0.0.1:5432/dsa_intelligence",
        "GEMINI_API_KEY": "your_key_here",
        "VECTOR_STORE_BACKEND": "pgvector",
        "SANDBOX_MODE": "disabled"
      }
    }
  }
}
```

---

## 13. Express REST API v1 Reference

Versioned routes are mounted under `/api/v1/*` with backward-compatible `/api/*` aliases in [`backend/server.js`](backend/server.js). Every response includes `X-Trace-Id` propagation.

### Health & Observability Probes

| Method | Path | Auth | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/health/live` | Public | Lightweight process liveness check (`status: 'alive'`, uptime). |
| `GET` | `/health/ready` | Public | Dependency readiness check (`200` when PostgreSQL + `pgvector` extension healthy, `503 degraded` otherwise). |
| `GET` | `/api/v1/stats` | Optional | Vector chunk counts, sources/documents/problems counts, cache/queue mode, auth mode, guardrail flag, and metrics snapshot. |

### Authentication & Conversations

| Method | Path | Auth / Role | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/auth/register` | Public (Rate-Limited) | Creates user (`name`, `email`, `password >= 8 chars`), hashes with `scrypt`, returns `{ user, token, expiresInSeconds }`. First user gets `admin`; subsequent users get `user`. |
| `POST` | `/api/v1/auth/login` | Public (Rate-Limited) | Verifies credentials, updates `last_login_at`, returns HS256 JWT. |
| `POST` | `/api/v1/auth/logout` | Bearer JWT | Revokes token `jti` in PostgreSQL `revoked_tokens`. |
| `GET` | `/api/v1/auth/me` | `requireAuth` | Returns authenticated user claims and `authType` (`jwt` or `api_key`). |
| `GET` | `/api/v1/conversations` | `requireAuth` | Lists threads owned by the user (or all threads for `admin`). |
| `GET` | `/api/v1/conversations/:threadId` | `requireAuth` | Returns conversation metadata + turn history with strict ownership verification (`403` cross-user). |

### DSA Intelligence, Retrieval, Validation & Ingestion

| Method | Path | Auth / Role | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/chat` | Optional/Required | Runs full 8-node LangGraph swarm (`question`, `submittedCode`, `language`, `hintMode`, `threadId`, `retrievalMode`). |
| `POST` | `/api/v1/chat/stream` | Optional/Required | Server-Sent Events (`start`, `agent_progress`, `complete`, `error`) streaming per-node execution live. |
| `POST` | `/api/v1/mcp/query` | Optional/Required | Direct hybrid/dense/lexical search backed by Redis cache + `PostgresPgvectorStore`. |
| `POST` | `/api/v1/mcp/analyze` | Optional/Required | Structured bug/complexity analysis returning `analysis` + legacy `analysisText`. |
| `GET` | `/api/v1/problems` | Optional/Required | Filter catalog (`?q=`, `?difficulty=`, `?topic=`, `?limit=`). |
| `GET` | `/api/v1/problems/:problemKey` | Optional/Required | Full problem statement, constraints, test cases, and related RAG chunks. |
| `POST` | `/api/v1/hints` | Optional/Required | Curated or LLM-generated progressive hints (`hintLevel: 1..3`). |
| `POST` | `/api/v1/validate` | Optional/Required | Static guardrail + isolated Docker sandbox execution validation (`execute: true/false`). |
| `POST` | `/api/v1/ingestion/sync` | **`requireRole('admin')`** | Triggers immediate or queued (`asyncQueue: true`) sync for `pdf`, `markdown`, `codeforces`, or `url`. |
| `GET` | `/api/v1/ingestion/jobs` | Optional/Required | Lists recent ingestion jobs + supported connectors. |

---

## 14. React 19 + Vite Frontend Studio

Located under [`src/`](src/App.jsx) and built with **React 19, Vite 6, Tailwind CSS v4, and Lucide Icons**:

| View / Component | File | Capabilities |
| :--- | :--- | :--- |
| **Root Shell & Session** | [`src/App.jsx`](src/App.jsx), [`src/utils/apiClient.js`](src/utils/apiClient.js), [`src/components/Header.jsx`](src/components/Header.jsx) | Persists JWT session, verifies `/api/v1/auth/me` on boot, attaches `Authorization: Bearer` headers across all tabs, shows Guardrails & RBAC role badges (`admin`/`user`). |
| **Auth Modal** | [`src/components/AuthModal.jsx`](src/components/AuthModal.jsx) | Glassmorphic Sign-In / Registration dialog with clear role provisioning guidance and error alerts. |
| **Chat Studio** | [`src/components/GeminiChatView.jsx`](src/components/GeminiChatView.jsx), [`src/components/MarkdownRenderer.jsx`](src/components/MarkdownRenderer.jsx) | SSE live node progress indicator, collapsible PostgreSQL Session History sidebar (`+ New` & thread switching), language selector, Hint-First toggle, code snippet drawer, XSS-safe Markdown + syntax code blocks with Copy button, citation pills, and Guardrail status badges. |
| **Problem-Solving Workspace** | [`src/components/ProblemSolverWorkspace.jsx`](src/components/ProblemSolverWorkspace.jsx) | Catalog selector (`Two Sum`, etc. or custom prompt), multi-language code templates (`Python`, `C++`, `Java`, `JS`), progressive hints button, static analysis, sandbox validation status, and full swarm execution. |
| **Knowledge & RAG Explorer** | [`src/components/KnowledgeExplorer.jsx`](src/components/KnowledgeExplorer.jsx), [`src/components/PinterestCard.jsx`](src/components/PinterestCard.jsx) | Live `pgvector` chunk/doc stats, Hybrid/Dense/Lexical search tester, Admin RBAC-protected Source Connector Sync queue panel, ingestion job monitor, and Pinterest-style DSA concept cards. |
| **8-Node Graph Visualizer** | [`src/components/AgentGraphVisualizer.jsx`](src/components/AgentGraphVisualizer.jsx) | Interactive visualization of conditional & parallel LangGraph routing plus quick launch into Chat Studio. |
| **MCP Tool Tester** | [`src/components/McpToolTester.jsx`](src/components/McpToolTester.jsx) | Interactive UI harness for exercising all 7 MCP tool endpoints with latency measurement. |

---

## 15. PostgreSQL Schema & Migrations Reference

Migrations live under `db/migrations/` and run idempotently via `node db/migrate.js` (`npm run migrate`), tracked in `migrations_history`:

| Migration File | Tables / Indexes Created |
| :--- | :--- |
| [`001_init_pgvector.sql`](db/migrations/001_init_pgvector.sql) | Enables `vector` + `pgcrypto`; creates `sources`, `documents` (GIN `topics`/`metadata`), `parent_sections`, `chunks` (`vector(768)` + `chk_embedding_dim_768`, HNSW index `idx_chunks_embedding_hnsw`, stored `tsvector` + GIN index `idx_chunks_tsv_gin`), and `ingestion_jobs`. |
| [`002_conversations_and_audit.sql`](db/migrations/002_conversations_and_audit.sql) | Creates `conversations`, `conversation_turns`, `langgraph_checkpoints`, `audit_logs`, and `dsa_problems`. |
| [`003_seed_dsa_catalog.sql`](db/migrations/003_seed_dsa_catalog.sql) | Seeds 5 canonical DSA catalog problems (`two-sum`, `binary-search`, `valid-parentheses`, `maximum-subarray`, `number-of-islands`) with progressive hints and deterministic test cases. |
| [`004_users_auth_rbac.sql`](db/migrations/004_users_auth_rbac.sql) | Creates `users` (unique case-insensitive email index, `role IN ('user', 'admin')`, `is_active`), `revoked_tokens` (`jti` PK), `idx_conversations_user_updated`, `audit_logs.user_id`, and `ingestion_jobs.triggered_by`. |

---

## 16. Repository Directory Structure

```text
c:\Users\kshit\Desktop\langhgraph
├── .env.example                     # Complete documented environment configuration template
├── .github/workflows/
│   ├── deploy.yml                   # Quality + Eval Gate -> IAM OIDC -> ECR -> Trivy -> EKS + S3/CF
│   └── terraform.yml                # Terraform plan/apply automation
├── Dockerfile                       # Non-root Node 22 multi-stage API & static SPA container
├── docker-compose.yml               # Local pgvector (PG16), Redis 7, migrate, api, worker stack
├── package.json                     # ESM project manifest, scripts, and locked dependencies
├── vite.config.js                   # Vite 6 bundler + /api & /health local proxy config
├── config/
│   └── index.js                     # Zod-validated centralized configuration loader
├── backend/
│   ├── server.js                    # Express API v1, Auth/RBAC, SSE streaming, SPA fallback
│   ├── mcp-server.js                # Stdio MCP Server (7 Zod tools + resources + prompts)
│   └── middleware/
│       ├── auth.js                  # JWT Bearer & x-api-key resolver, requireAuth, requireRole
│       ├── rateLimiter.js           # HybridRedisRateLimitStore (ioredis + memory fallback)
│       ├── sanitizer.js             # Recursive XSS/HTML/null-byte request sanitizer
│       └── trace.js                 # Request traceId, structured HTTP logs & error handler
├── core/
│   ├── indexer.js                   # CLI seed indexer for docs/dsa.pdf
│   ├── cliQuery.js                  # Interactive terminal CLI over DsaApplicationService
│   ├── multiAgentGraph.js           # 8-node LangGraph StateGraph + parallel/conditional routing
│   ├── pgCheckpointer.js            # Conversation, turn, ownership & checkpoint persistence
│   └── utils/
│       ├── logger.js                # Winston JSON logger + logAgentAction helper
│       └── piiRedactor.js           # PII & credential pattern scrubber
├── db/
│   ├── pool.js                      # PostgreSQL connection pool, transactions & health check
│   ├── migrate.js                   # Idempotent SQL migration runner
│   ├── vectorStore.js               # VectorStore interface, PostgresPgvectorStore (HNSW+FTS+RRF) & Pinecone adapter
│   └── migrations/                  # 001..004 SQL schema & seed migrations
├── docs/
│   ├── ARCHITECTURE.md              # Phase 0 audit vs. target design specification
│   └── dsa.pdf                      # Initial seed DSA textbook corpus (211 indexed chunks)
├── eval/
│   ├── goldenDataset.json           # Curated DSA retrieval benchmark queries & expected topics
│   └── runEval.js                   # Recall@K, Precision@K, MRR, nDCG offline & live PG evaluator
├── execution/
│   ├── languages.js                 # Python, JS, C++17, Java 21 compiler/runtime adapters
│   ├── sandboxRunner.js             # Isolated ephemeral Docker runner (--network=none, non-root)
│   └── testSuites.js                # Deterministic pattern test suites & constraint edge cases
├── ingestion/
│   ├── pipeline.js                  # Orchestrates extract -> redact -> chunk -> embed -> upsert
│   ├── worker.js                    # Async ingestion worker (SQS pollSqsOnce + PG SKIP LOCKED)
│   ├── migratePineconeToPg.js       # 768-dim Pinecone -> pgvector migration script
│   ├── chunkers/                    # structureChunker.js & codeChunker.js
│   ├── connectors/                  # pdf, markdown, codeforces, url connectors + registry
│   ├── embeddings/                  # GeminiEmbeddingProvider, LocalHash, KeyRotator
│   └── queue/                       # PostgresLocalJobQueue & SqsJobQueueAdapter
├── prompts/
│   ├── guardrails.js                # Input jailbreak/exploit gate & output privacy/citation/honesty guards
│   ├── contextBuilder.js            # Token-budgeted untrusted-block prompt assembly
│   ├── llmHarness.js                # Multi-key Gemini + fallback LLM client & CircuitBreaker
│   ├── schemas.js                   # Zod schemas + verifyCitations grounding audit
│   └── templates/                   # Versioned system prompts for each agent node
├── services/
│   ├── authService.js               # scrypt password hashing, HS256 JWT sign/verify, JTI logout
│   ├── cacheService.js              # ioredis cache + memory fallback
│   ├── dsaService.js                # Shared application service (API + MCP + CLI) & DB audit logs
│   └── metricsService.js            # Request, graph, LLM, retrieval & token counters/latencies
├── src/                             # React 19 + Tailwind v4 Frontend SPA
│   ├── App.jsx
│   ├── utils/apiClient.js           # authFetch, Bearer header injector, session persistence
│   └── components/                  # AuthModal, MarkdownRenderer, GeminiChatView, ProblemSolverWorkspace, etc.
├── k8s/                             # deployment.yaml, worker-deployment.yaml, service.yaml, hpa.yaml, network-policy.yaml
├── terraform/                       # AWS VPC, EKS, ECR, S3, CloudFront/ALB, WAF, ElastiCache, SQS, RDS PostgreSQL, Secrets, OIDC
└── tests/
    ├── unit/                        # Core chunking, RRF, KeyRotator, Auth, Guardrails, Worker unit tests
    ├── adversarial/                 # Injection, SSRF, Docker isolation, RBAC 401/403, jailbreak tests
    ├── integration/                 # Parallel LangGraph execution, SSE API & live PostgreSQL tests
    └── e2e/                         # Full HTTP user journey tests
```

---

## 17. Local Development Setup & Quickstart

### Option A: Local Development (Docker DB/Redis + Hot-Reload Node/Vite)

1. **Clone & Install Dependencies**
   ```bash
   git clone https://github.com/kshitijx07/dsa-agent.git
   cd dsa-agent
   npm install
   ```

2. **Configure Environment Variables**
   ```bash
   cp .env.example .env
   ```
   Edit `.env` (never commit `.env`—it is ignored in `.gitignore`) and set at minimum:
   ```dotenv
   DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:5432/dsa_intelligence
   REDIS_URL=redis://127.0.0.1:6379
   GEMINI_API_KEY=key1,key2,key3
   JWT_SECRET=replace-with-strong-32-char-random-secret
   AUTH_MODE=optional
   ```

3. **Start PostgreSQL (`pgvector`) & Redis via Docker Compose**
   ```bash
   docker compose up -d postgres redis
   ```

4. **Run SQL Migrations & Index Seed Corpus (`docs/dsa.pdf`)**
   ```bash
   npm run migrate
   npm run index
   ```
   *Re-running `npm run index` is idempotent: unchanged documents report `documentsUnchanged: 1, chunksEmbedded: 0`.*

5. **Build UI & Launch Full Stack**
   ```bash
   npm run build
   npm run server    # API + Built SPA on http://localhost:3001
   npm run worker    # Background ingestion queue worker
   npm run dev       # Optional Vite HMR dev UI on http://127.0.0.1:5173
   ```

6. **Optional: Interactive CLI & Local MCP Stdio Server**
   ```bash
   npm run chat
   npm run mcp
   ```

### Option B: Full Docker Compose Stack

```bash
docker compose up -d --build
```
Starts `postgres` (`pgvector:pg16`), `redis` (`redis:7-alpine`), one-shot `migrate`, `api` (`:3001`), and `worker`.

---

## 18. Cloud-Native AWS Infrastructure & CI/CD

### 18.1 Terraform Modules Inventory

Defined in [`terraform/main.tf`](terraform/main.tf):

| Module | AWS Resource & Architectural Role |
| :--- | :--- |
| `vpc` | Multi-AZ public/private subnets, NAT & internet gateways. |
| `rds_postgres` | Managed **Amazon RDS PostgreSQL 16** (`pgvector`-compatible), encrypted private subnet placement, security group ingress limited to VPC CIDR, and automated backups. |
| `eks` & `ecr` | Managed Amazon EKS worker nodes and Amazon ECR image registry (`dsa-swarm-app`). |
| `s3` + `cloudfront_alb` + `waf` | Hosts React static bundle in private S3 (OAC); CloudFront routes `/*` -> S3 and `/api/*` -> ALB -> EKS pods behind AWS WAFv2 (eliminating cross-origin issues). |
| `elasticache` & `sqs` | Managed Redis for `REDIS_URL` and FIFO SQS queue for `SQS_QUEUE_URL` when provisioned & injected via Kubernetes secrets. |
| `secrets`, `signer`, `iam_oidc` | AWS Secrets Manager (`dsa-swarm-secrets`), KMS/Signer, and passwordless GitHub Actions OIDC deploy role (`arn:aws:iam::293693563278:role/dsa-github-actions-role-prod`). |

### 18.2 Kubernetes Deployment & Network Policies

- **`k8s/deployment.yaml`:** Non-root container (`runAsUser: 10001`), `AUTH_MODE="required"`, `VECTOR_STORE_BACKEND="pgvector"`, secrets injected via `secretRef: dsa-swarm-secrets`, resource requests (`100m` CPU / `192Mi` RAM) & limits (`500m` / `512Mi`), liveness probe (`/health/live`), and dependency-aware readiness probe (`/health/ready`).
- **`k8s/worker-deployment.yaml`:** Dedicated background ingestion worker (`node ingestion/worker.js`) running non-root (`10001`).
- **`k8s/hpa.yaml` & `k8s/network-policy.yaml`:** Horizontal Pod Autoscaler and Kubernetes NetworkPolicy restricting pod-to-pod/egress traffic.

### 18.3 GitHub Actions OIDC + Trivy Pipeline

[`deploy.yml`](.github/workflows/deploy.yml) executes two gated stages on push/PR to `main`:
1. **`quality-and-eval`:** Installs dependencies, runs `npm run lint`, `npm test` (unit + adversarial suites), `npm run eval -- --offline`, `npm audit`, and `npm run build`.
2. **`build-scan-deploy` (`main` push only):** Authenticates via **AWS IAM OIDC** (no static AWS keys), builds the Docker image, pushes to ECR, enforces a **blocking Trivy vulnerability scan**, runs rolling EKS deployments, syncs `dist/` to S3, and invalidates CloudFront.

---

## 19. Retrieval Evaluation & Verification Suite

### 19.1 Live Hybrid RAG Benchmark Results

Measured directly via `node eval/runEval.js --live` against local PostgreSQL 16 + `pgvector` (`211` indexed chunks from `docs/dsa.pdf`, `datasetSize: 6` queries from [`eval/goldenDataset.json`](eval/goldenDataset.json)):

| Retrieval Mode | Recall@5 | Precision@5 | MRR | nDCG@5 |
| :--- | :---: | :---: | :---: | :---: |
| **Dense Only (`HNSW Cosine`)** | `0.8333` | `0.3889` | `0.7222` | `0.7500` |
| **Lexical Only (`tsvector GIN`)** | `0.8333` | `0.3889` | `0.6667` | `0.7103` |
| **Hybrid (`RRF + Reranker`)** | **`0.8333`** | **`0.3889`** | **`0.7500`** | **`0.7718`** |

Hybrid fusion + reranking improved both **MRR (+0.0278 over dense, +0.0833 over lexical)** and **nDCG@5 (+0.0218 over dense, +0.0615 over lexical)** on the live PostgreSQL dataset.

### 19.2 Automated Test Suites

| Command | Scope | Verified Result |
| :--- | :--- | :--- |
| `npm run lint` | Syntax check across all repository JavaScript ESM modules | **47 modules passed** |
| `npm run test:unit` | Structure/code chunking, PII scrubbing, 768-dim embedding validation, `KeyRotator` cooldown/rotation, `buildSanitizedTsQuery`, RRF + diversity, language adapters, `verifyCitations`, `CircuitBreaker`, `AuthService` (`scrypt`/HS256/revocation), input/output guardrails, SQS worker poll | **16/16 passed** |
| `npm run test:adversarial` | XSS & prompt injection neutralization, SSRF & LeetCode GraphQL blocking, sandbox `--network=none`/`--read-only`/`--cap-drop=ALL` validation, malformed MCP payloads, missing API key handling, `/health/ready` `503` degradation, JWT/RBAC `401`/`403` enforcement, LangGraph pre-LLM jailbreak blocking | **8/8 passed** |
| `npm run test:integration` | 7/8-node workflow execution (mocked LLM), parallel `retrievalAgent || codeAnalyzer` non-duplication, Express REST + SSE endpoints, live PostgreSQL + `pgvector` connectivity | **4/4 passed** |
| `npm run test:e2e` | Complete HTTP journey (`POST /api/v1/chat` -> retrieval -> citation grounding -> `POST /api/v1/validate`) over `DsaApplicationService` (mocked LLM/store) | **1/1 passed** |
| `npm run build` | Production React 19 + Tailwind CSS v4 Vite bundle (`dist/`) | **Built cleanly (`2.39s`)** |

---

## 20. Implementation Status Matrix (Implemented vs. Optional)

| Capability | Status | Notes |
| :--- | :--- | :--- |
| **PostgreSQL 16 + `pgvector` Hybrid Store & Migrations** | **Implemented & Verified Live** | `HNSW` + `tsvector` GIN + RRF + JSONB + `001..004` migrations running locally via Docker Compose. |
| **8-Node LangGraph Swarm + `PgCheckpointer`** | **Implemented & Verified Live** | Verified with live Gemini multi-key rotation (`4` keys) + checkpoint/turn persistence. |
| **JWT Auth, `scrypt` Hashing, RBAC & Conversation Ownership** | **Implemented & Verified Live** | Tested end-to-end across HTTP (`401`/`403`/revocation/ownership) and React `AuthModal`. |
| **AI Input/Output Guardrails** | **Implemented & Verified Live** | Pre-LLM jailbreak gate, PII/secret redaction, fabricated citation stripping, execution honesty. |
| **Redis Cache & Hybrid Rate Limiter** | **Implemented & Verified** | Connects to `REDIS_URL` when set; falls back gracefully to in-memory store. |
| **MCP Stdio Server (`backend/mcp-server.js`)** | **Implemented & Unit-Tested** | 7 Zod tools + resources + prompts; tested via `invokeMcpTool` unit & adversarial suites. |
| **Codeforces API & Authorized URL Connectors** | **Implemented** | SSRF protection & LeetCode scraping block tested; live external Codeforces sync requires outbound internet access. |
| **Isolated Docker Code Sandbox (`SANDBOX_MODE=docker`)** | **Optional (Opt-In)** | Disabled safely (`static_only`) unless `SANDBOX_MODE=docker` and Docker socket/images are enabled on host. |
| **AWS SQS Queue (`SqsJobQueueAdapter`)** | **Optional (Cloud Credentialed)** | Falls back automatically to `PostgresLocalJobQueue` when `SQS_QUEUE_URL` is unset. |
| **Pinecone Adapter & AWS Terraform/EKS Stack** | **Optional (Cloud Credentialed)** | Provisioning & OIDC CI/CD manifests defined under `terraform/`, `k8s/`, and `.github/workflows/`; requires AWS account/credentials to apply. |

---

## 21. Environment Configuration Reference

All settings are validated on startup in [`config/index.js`](config/index.js) via Zod and documented in [`.env.example`](.env.example).

### 21.1 Core Server, Database & Vector Backend

| Variable | Default | Description |
| :--- | :--- | :--- |
| `NODE_ENV` | `development` | Runtime mode (`development`, `test`, `production`). |
| `PORT` | `3001` | Express HTTP port. |
| `LOG_LEVEL` | `info` | Winston JSON log verbosity. |
| `DATABASE_URL` | `postgresql://postgres:postgres@localhost:5432/dsa_intelligence` | Primary PostgreSQL + `pgvector` connection URI. |
| `PG_POOL_MAX` | `15` | Maximum pooled database connections. |
| `VECTOR_STORE_BACKEND` | `pgvector` | Vector store backend (`pgvector` default, `pinecone` optional adapter). |
| `PINECONE_API_KEY` | `""` | Only needed when `VECTOR_STORE_BACKEND=pinecone` or migrating legacy vectors. |
| `PINECONE_INDEX_NAME` | `kshitij` | Source Pinecone index name (`768`-dim). |

### 21.2 LLM, Multi-Key Rotation & Embeddings

| Variable | Default | Description |
| :--- | :--- | :--- |
| `LLM_PROVIDER` | `gemini` | Active LLM provider (`gemini` or `openai-compatible`). |
| `GEMINI_API_KEY` | `""` | Comma-separated Gemini API keys for proactive round-robin rotation & `429` cooldown. |
| `GEMINI_MODEL` | `gemini-2.5-flash` | Primary reasoning/synthesis model. |
| `GEMINI_FALLBACK_MODEL` | `gemini-2.0-flash` | Automatic fallback model when primary hits rate limits/errors. |
| `LLM_TIMEOUT_MS` | `18000` | Per-call timeout budget. |
| `LLM_MAX_RETRIES` | `3` | Retry count with key rotation and exponential jitter. |
| `MAX_TOKEN_BUDGET` | `12000` | Per-graph execution cumulative token ceiling. |
| `MAX_MODEL_CALLS` | `10` | Per-graph execution LLM call cap. |
| `LANGGRAPH_RECURSION_LIMIT` | `15` | Bounded LangGraph superstep limit. |
| `EMBEDDING_PROVIDER` | `gemini` | Embedding backend (`gemini` or deterministic `local-hash` for offline tests). |
| `GEMINI_EMBEDDING_MODEL` | `gemini-embedding-001` | Embedding model identifier recorded on every chunk row. |
| `EMBEDDING_MODEL_VERSION` | `v1` | Recorded alongside `embedding_model` to prevent silent mixing. |
| `EMBEDDING_DIMENSION` | `768` | Verified output dimensionality matching `vector(768)`. |
| `EMBEDDING_BATCH_SIZE` | `5` | Chunks embedded per batch during ingestion. |
| `EMBEDDING_BATCH_DELAY_MS` | `1500` | Inter-batch throttle delay for provider rate limits. |

### 21.3 Hybrid Retrieval, Sandbox, Auth & Scaling

| Variable | Default | Description |
| :--- | :--- | :--- |
| `RETRIEVAL_DENSE_TOP_K` | `12` | Candidate pool from `pgvector` HNSW cosine search. |
| `RETRIEVAL_LEXICAL_TOP_K` | `12` | Candidate pool from PostgreSQL `tsvector` GIN search. |
| `RETRIEVAL_RRF_K` | `60` | Reciprocal Rank Fusion constant $k$. |
| `RETRIEVAL_FINAL_TOP_K` | `6` | Final diversified chunks supplied to generation agents. |
| `RETRIEVAL_MAX_CONTEXT_CHARS` | `12000` | Maximum character budget for assembled prompt context. |
| `ENABLE_RERANK` | `true` | Enables overlap reranking and diversity selection. |
| `ENABLE_PARENT_EXPANSION` | `true` | Appends parent section context for matched chunks. |
| `SANDBOX_MODE` | `disabled` | `disabled` (static-only) or `docker` (ephemeral `--network=none` container). |
| `SANDBOX_TIMEOUT_MS` | `5000` | Hard wall-clock kill timer for sandbox runs. |
| `SANDBOX_MEMORY_MB` | `128` | Docker `--memory` cap per execution container. |
| `REDIS_URL` | `""` | Optional Redis URI for RAG query caching & distributed rate limiting. |
| `SQS_QUEUE_URL` | `""` | Optional AWS SQS FIFO queue URL for distributed ingestion workers. |
| `AUTH_MODE` | `optional` | `optional` (anonymous reads + protected user/admin routes) or `required` (strict global auth). |
| `JWT_SECRET` | dev fallback | **Must be set to a strong 32+ char secret in production.** |
| `JWT_EXPIRES_IN_SECONDS` | `86400` | JWT TTL (24 hours default). |
| `CORS_ORIGINS` | `""` | Comma-separated allowed browser origins (empty allows dev origins). |
| `API_AUTH_KEYS` | `""` | Comma-separated static `x-api-key` service keys mapped to `admin` role. |
| `RATE_LIMIT_MAX_REQUESTS` | `60` | Requests allowed per `RATE_LIMIT_WINDOW_MS` (`60000ms`) per tenant/IP. |

---

## 22. End-to-End API Walkthrough (cURL Examples) & Troubleshooting

### 22.1 Register, Sign In & Query Grounded RAG + LangGraph Swarm

```bash
# 1. Register user (first user in empty DB becomes admin; subsequent users get role 'user')
curl -s -X POST http://localhost:3001/api/v1/auth/register \
  -H "Content-Type: application/json" \
  -d '{"name":"Alice Engineer","email":"alice@dsa.dev","password":"StrongPassword123!"}'

# 2. Sign in to obtain JWT access token
TOKEN=$(curl -s -X POST http://localhost:3001/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"alice@dsa.dev","password":"StrongPassword123!"}' | node -e "const d=JSON.parse(require('fs').readFileSync(0,'utf8')); console.log(d.token)")

# 3. Ask a DSA question through the 8-node LangGraph Swarm
curl -s -X POST http://localhost:3001/api/v1/chat \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $TOKEN" \
  -d '{
    "question": "Explain Binary Search Tree insertion and worst-case vs average complexity.",
    "language": "python",
    "hintMode": false,
    "threadId": "bst-study-session"
  }'

# 4. Retrieve saved user-scoped conversation turns
curl -s http://localhost:3001/api/v1/conversations/bst-study-session \
  -H "Authorization: Bearer $TOKEN"
```

### 22.2 Common Operational Issues

| Symptom | Cause & Fix |
| :--- | :--- |
| `/health/ready` returns `503 degraded` | PostgreSQL container is stopped or migrations (`npm run migrate`) have not been applied yet. Run `docker compose up -d postgres redis` then `npm run migrate`. |
| Grounded retrieval returns `0` chunks | Seed textbook `docs/dsa.pdf` has not been indexed yet. Run `npm run index`. |
| `403 Forbidden` on `/api/v1/ingestion/sync` | Ingestion mutations require `role === 'admin'`. Sign in as an admin user (or pass a configured `x-api-key`). |
| Sandbox returns `executionStatus: 'disabled'` | Expected safe default (`SANDBOX_MODE=disabled`). Set `SANDBOX_MODE=docker` on a host with Docker daemon access to enable isolated container execution. |
| Ingestion worker jobs stay `queued` | Ensure `npm run worker` is running alongside `npm run server`. |

---

## License

ISC License — built by [kshitijx07](https://github.com/kshitijx07/dsa-agent).
