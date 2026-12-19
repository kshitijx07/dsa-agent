<div align="center">

# DSA Multi-Agent LangGraph Intelligence Platform

**Full-Stack GenAI & Multi-Agent RAG Engineering System for Algorithmic Problem Solving, Live Platform Practice, Code Validation, Spaced-Repetition Mastery, and Multimodal Visual Reasoning**

[![Node.js](https://img.shields.io/badge/Node.js-22_ESM-339933?style=flat-square&logo=node.js&logoColor=white)](https://nodejs.org/)
[![LangGraph](https://img.shields.io/badge/LangGraph-9--Node_StateGraph-1C3C3C?style=flat-square)](https://langchain-ai.github.io/langgraphjs/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL_16-pgvector_0.8.6_%2B_FTS-336791?style=flat-square&logo=postgresql&logoColor=white)](https://github.com/pgvector/pgvector)
[![MCP](https://img.shields.io/badge/MCP-16_Zod_Tools_%2B_In--Chat-6B4FBB?style=flat-square)](https://modelcontextprotocol.io/)
[![Billing](https://img.shields.io/badge/Billing-3--Tier_Razorpay_Sandbox_%2B_Stripe-0C2451?style=flat-square)](./services/billingService.js)
[![React](https://img.shields.io/badge/React_19-Vite_6_%2B_Dual_Theme_UI-80C9CB?style=flat-square&logo=react&logoColor=black)](https://react.dev/)
[![GCP](https://img.shields.io/badge/GCP_(live)-Cloud_Run_%2B_Cloud_SQL_%2B_Secret_Manager-4285F4?style=flat-square&logo=googlecloud&logoColor=white)](./terraform-gcp)
[![Terraform](https://img.shields.io/badge/AWS-EKS_%2B_RDS_%2B_CloudFront_%2B_WAF-FF9900?style=flat-square&logo=amazonaws&logoColor=white)](./terraform)

**Live (GCP Cloud Run):** https://dsa-agent-api-113562356909.asia-south1.run.app

</div>

---

## Table of Contents

1. [Executive Overview](#1-executive-overview)
   - [Why not just LeetCode + a chat AI? (Coach me)](#why-not-just-leetcode--a-chat-ai-coach-me)
   - [Why RAG: what retrieval over your own history makes possible](#why-rag-what-retrieval-over-your-own-history-makes-possible)
2. [Engineering Philosophy & Problem vs. Solution](#2-engineering-philosophy--problem-vs-solution)
3. [End-to-End RAG & GenAI Use Cases (19 Capabilities)](#3-end-to-end-rag--genai-use-cases-19-capabilities)
4. [System Architecture & Diagrams](#4-system-architecture--diagrams)
   - [4.1 High-Level Platform Topology](#41-high-level-platform-topology)
   - [4.2 9-Node LangGraph Multi-Agent Orchestration](#42-9-node-langgraph-multi-agent-orchestration)
   - [4.3 End-to-End Request Wiring & Lifecycle Sequence](#43-end-to-end-request-wiring--lifecycle-sequence)
   - [4.4 Complete 17-Table PostgreSQL + pgvector ER Diagram](#44-complete-17-table-postgresql--pgvector-er-diagram)
5. [Database Structure, Schema & Migrations Reference (001–013)](#5-database-structure-schema--migrations-reference-001013)
   - [5.1 Knowledge Corpus & Tenant-Scoped Private RAG Tables](#51-knowledge-corpus--tenant-scoped-private-rag-tables)
   - [5.2 Conversation State, LangGraph Checkpoints & Audit Tables](#52-conversation-state-langgraph-checkpoints--audit-tables)
   - [5.3 Authentication, RBAC, Learner Memory & Semantic Cache Tables](#53-authentication-rbac-learner-memory--semantic-cache-tables)
   - [5.4 Problem Catalog & Vector Similarity Table](#54-problem-catalog--vector-similarity-table)
   - [5.5 Subscriptions, Billing, Usage Quotas, Company Prep & Leaderboard Tables](#55-subscriptions-billing-usage-quotas-company-prep--leaderboard-tables)
6. [Backend Wiring & Service Architecture](#6-backend-wiring--service-architecture)
   - [6.1 Express Request Middleware Chain](#61-express-request-middleware-chain)
   - [6.2 Unified Service Layer (`services/dsaService.js`)](#62-unified-service-layer-servicesdsaservicejs)
   - [6.3 Multi-Tenant Private RAG & Semantic Cache Isolation](#63-multi-tenant-private-rag--semantic-cache-isolation)
   - [6.4 Spaced Repetition (SM-2) & Bug Taxonomy Engine](#64-spaced-repetition-sm-2--bug-taxonomy-engine)
   - [6.5 Live Competitive Programming Platform Integration](#65-live-competitive-programming-platform-integration)
7. [Hybrid Retrieval & Ingestion Pipeline](#7-hybrid-retrieval--ingestion-pipeline)
   - [7.1 Pluggable Source Connectors (5 Backends)](#71-pluggable-source-connectors-5-backends)
   - [7.2 Structure-Aware & Code-Aware Chunking](#72-structure-aware--code-aware-chunking)
   - [7.3 Dense HNSW + Sparse `tsvector` GIN + RRF Fusion](#73-dense-hnsw--sparse-tsvector-gin--rrf-fusion)
   - [7.4 Gemini Access: Key Rotation by Limits, Vertex AI & `CircuitBreaker`](#74-gemini-access-key-rotation-by-limits-vertex-ai--circuitbreaker)
8. [LangGraph Swarm Nodes, Streaming & Vision Extraction](#8-langgraph-swarm-nodes-streaming--vision-extraction)
   - [8.1 Shared Typed State (`SwarmState`)](#81-shared-typed-state-swarmstate)
   - [8.2 Node Contracts & Conditional/Parallel Routing](#82-node-contracts--conditionalparallel-routing)
   - [8.3 Live SSE Token & Stage Streaming](#83-live-sse-token--stage-streaming)
   - [8.4 When a Stream Breaks Part-Way](#84-when-a-stream-breaks-part-way)
9. [AI Guardrails, Security, Auth & Sandbox Execution](#9-ai-guardrails-security-auth--sandbox-execution)
10. [Model Context Protocol (MCP): In-Chat & Stdio IDE Integration](#10-model-context-protocol-mcp-in-chat--stdio-ide-integration)
11. [Express REST API v1 Complete Reference](#11-express-rest-api-v1-complete-reference)
12. [Frontend Architecture (React 19 + Dual Themes & Responsive UI)](#12-frontend-architecture-react-19--dual-themes--responsive-ui)
13. [Repository Directory Structure](#13-repository-directory-structure)
14. [Local Development Setup & Commands](#14-local-development-setup--commands)
15. [Cloud Deployment: GCP (live) & AWS](#15-cloud-deployment-gcp-live--aws)
   - [15.1 GCP: Cloud Run + Cloud SQL (live)](#151-gcp-cloud-run--cloud-sql-live)
   - [15.2 AWS: EKS + RDS + CloudFront (Terraform + CI/CD)](#152-aws-eks--rds--cloudfront-terraform--cicd)
16. [RAG Triad Evaluation & Automated Test Results](#16-rag-triad-evaluation--automated-test-results)
17. [Environment Configuration Reference](#17-environment-configuration-reference)
18. [Operational Troubleshooting](#18-operational-troubleshooting)
19. [3-Tier Subscriptions, RBAC, Razorpay Sandbox, Company Prep Advisor & Leaderboard](#19-3-tier-subscriptions-rbac-razorpay-sandbox-company-prep-advisor--leaderboard)
20. [Production System Design, Scaling, Governance & SRE Controls](#20-production-system-design-scaling-governance--sre-controls)

---

## 1. Executive Overview

The **DSA Multi-Agent LangGraph Intelligence Platform** (`v3.0.0`) is a full-stack GenAI engineering assistant focused on **Data Structures & Algorithms (DSA)** mastery, interview preparation, code analysis, and source-grounded retrieval.

Instead of a single-prompt LLM wrapper, it wires together:
- **PostgreSQL 16 + `pgvector` (`0.8.6`) Unified Store (`34` base tables incl. `migrations_history` + `mv_leaderboard_rankings`):** Combines `768`-dim shared/private partial HNSW cosine indexes, generated `tsvector` GIN lexical indexes, JSONB topic/difficulty metadata, `parent_sections -> chunks` context expansion, user-scoped `visibility` isolation + expand-contract RLS policies on 6 tables, SM-2 learner memory, vector `semantic_cache`, problem `statement_embedding` similarity, LangGraph checkpoints, RBAC auth/revocation/rotating refresh tokens, scoped `mcp_tokens`, `organizations` cohorts, FinOps AI usage ledger (`cached_tokens`), transactional outbox, webhook DLQ, feature flags, and tamper-evident hash-chained audit trail.
- **9-Node LangGraph `StateGraph`:** Selectively routes requests across `inputGuardrail -> visionExtractor (optional) -> intentClassifier -> queryPlanner -> [retrievalAgent (single or dual-compare) || codeAnalyzer] -> problemSolver -> validator -> synthesizer`.
- **19 Production RAG & Agentic Flows:** From user-uploaded private notes, GitHub DSA repo sync, past solved submissions and a memory of your own wrong attempts to anti-spoiler editorial slicing, similar problem ladders, starter template injection, parallel "X vs Y" concept comparison, and spaced-repetition micro-quizzes.
- **Unified Interface Layer:** Express REST API v1 + Server-Sent Events (SSE) token/node streaming (`backend/server.js`), Gemini-style **in-chat MCP Tools** + external **stdio MCP server** (`backend/mcp-server.js`), and interactive CLI (`core/cliQuery.js`) all share `services/dsaService.js`.
- **Dual-Theme Winter UI + Responsive IDE Architecture (React 19):** **Dark Mode Aqua Splash** (`#80C9CB` on `#1C2223` / `#303A3B`) and **Light Mode Pastel Christmas Editorial** (`#FAFBF9` / `#FFFFFF`, Pine `#7DC49D`, Cranberry `#DF6B74`, Gold `#D9B15A`) with pre-paint theme hydration (`index.html`), mode-aware 3D clay artifacts (`Holiday3DScene.jsx`), northern-lights auroras, and adaptive responsive layouts verified from `375px` mobile to `1920px+` ultrawide displays.

### Why not just LeetCode + a chat AI? (Coach me)

On a judge site plus a chat AI you do each step yourself: run the tests, paste the error into a chat, look for
your old notes, remember that you made the same mistake last month. The chat AI cannot run your code against
the tests, has never seen your notes, forgets you between chats, and usually pastes the whole answer.

**Here, retrieval is the way you solve a problem.** Every problem in the Workspace runs through four stages,
and the last one feeds the first:

| Stage | What happens | Where it comes from |
|:---|:---|:---|
| 1. Brief | Opening a problem builds a **Problem Brief**: the pattern with a textbook page, what **your** notes, saved lessons and past solutions say about it, and the mistakes you repeat | Hybrid RAG over the textbook + private RAG over your library + learner memory (`core/briefingGraph.js`) |
| 2. Solve | A **solve path** of 3 to 5 steps, shown one at a time. Each step names its source; no code unless you ask | The model words the steps; a step may cite only a passage that was really retrieved |
| 3. Coach | **Coach me** runs your tests and finds the one idea you are missing | `core/coachGraph.js` (below) |
| 4. Learn | **Save this lesson** writes what the attempt taught you into your private library | `POST /api/v1/lessons` (a private `lesson` document, searched like your notes) |

The saved lesson is retrieved by the next brief and the next coach run, shown as *My lesson*. So the library
that answers you grows with every problem you solve. That is why this app needs RAG and a plain chat AI cannot
do the same job: the useful context is not in the model, it is in a textbook the answer must cite and in a
personal history that did not exist until you made it.

Without a login the brief is built from the textbook alone (when the server runs with `AUTH_MODE=optional`).
With no AI key the brief is built from the retrieved passages and the catalog hints, and says so.

API: `POST /api/v1/brief`, `POST /api/v1/brief/stream` (SSE) and `POST /api/v1/lessons` (needs a login).
The brief is also the MCP tool `brief_me_on_problem`.

### Why RAG: what retrieval over your own history makes possible

A model alone, however good, starts every chat knowing nothing about you and nothing about your textbook. The
three features below cannot be built by prompting a model. They exist only because the app stores your work and
retrieves it, and because it checks what it retrieved:

| What you get | Why a chat AI cannot do it | How retrieval does it |
|:---|:---|:---|
| **Mistake Memory.** "Same mistake as your attempt on *Binary Search* (3 Dec): off-by-one. What fixed it, in your lesson: *hi must start at n - 1*", with your old code next to your new code | It never saw your old code, and a chat does not remember last month | Every Coach run is kept as a private `attempt` document (code, verdict, bug types, missing idea). The next run searches your attempts by similarity to the code you just wrote (`find_my_similar_mistakes`), keeps only those with a shared bug type or a shared specific topic, and looks up your lesson or later passing attempt on that problem |
| **Honest textbook grounding.** *In your textbook: p.88*, or *Not in your textbook* plus a box to write the missing note | A model will happily "cite" a page that is about something else | A coverage gate (`core/grounding.js`) keeps a textbook passage only if it names the problem's topic. Your note is indexed with the topic, and the brief is rebuilt with it |
| **My Revision Pack** (`/revision`): flashcards for what is due, weak or recently wrong, from your own lesson, your own wrong code, and a textbook passage only where the book covers the topic | It has no record of what you got wrong or when you should see it again | Learner memory (SM-2) picks the topics; retrieval over your lessons, attempts and the textbook fills the cards. "I remembered / I forgot" updates the review date |

**Why the coverage gate checks words, not similarity scores (measured).** On the indexed `docs/dsa.pdf`,
the dense similarity of the top passages for the 12 catalog problems was between 0.53 and 0.62 whether the
passage was on topic or not: "Binary Search Tree" scored 0.615 for *Binary Search*, higher than "Merge Sort"
(0.606) for *Merge Intervals*. No threshold separates them. Requiring the passage to name the topic does:
*Binary Search* now cites p.88 (searching) and drops the BST and Shell Sort pages; *0/1 Knapsack*, *Maximum
Subarray* and *Codeforces 2295E* are honestly reported as not covered by this textbook. Your own notes and
lessons are never dropped by the gate.

Privacy: attempts are private to your account like notes, PII-scrubbed before indexing, kept to the newest 3 per
problem and 60 in total, never mixed into ordinary searches, and can be deleted in Knowledge.
**Coach me** is one button in the Workspace that does all of it in a single agent run on your attempt:

| Step | What the coach does | Piece of the stack |
|:---|:---|:---|
| 1. Run | Runs your code on the problem's tests in the locked-down sandbox | Tool: `validate_solution` |
| 2. Diagnose | Finds the bug type and the complexity | Tool: `analyze_code` |
| 3. Recall | Looks up **your** past solutions, **your** notes, the mistakes you repeat, and **your earlier attempts that went wrong the same way** | Private RAG + memory tools: `find_my_past_solutions`, `search_my_notes`, `get_my_learning_profile`, `find_my_similar_mistakes` |
| 4. Ground | Finds the one missing idea in the textbook, with a page citation, only from passages on the problem's topic | Hybrid RAG + coverage gate: `query_dsa_knowledge_base` with `focusTopics` |
| 5. Remember | Records the result, schedules your next review, picks the next problem | Learner memory (SM-2) + similar-problem search |

The result is one **Coach Report**: the failing test, the one idea you are missing (not the full solution),
where it comes from (*Textbook p.N / My notes / My past solution*), "you have made this mistake before",
your similar past solution, and a visible **trail of every tool call** with timings.

| | Judge site + chat AI | Coach me |
|:---|:---|:---|
| Runs your code on the tests before answering | No, it guesses from reading | Yes, and says "Verified by running N tests" only when it really ran |
| Knows your notes and past solutions | No | Yes, private to your account |
| Remembers your repeated mistakes | No | Yes, and tells you when it happens again |
| Gives away the answer | Usually | Only if you tick "Also show the full solution" |
| Shows where an idea comes from | Rarely | Every source is listed and can be opened |
| Shows how it worked | No | Tool trail in the report |

How the three GenAI pieces fit together (`core/coachGraph.js`):

- **MCP tools.** The coach never calls services directly. It calls the same registry (`core/toolRegistry.js`)
  that the MCP server exposes, so the app and an editor run identical code. The whole coach is also one MCP
  tool, `coach_my_attempt` (set `MCP_USER_ID` for the stdio server; without it personal tools refuse).
- **RAG.** Two kinds in one run: the shared textbook, and your own notes and solved submissions, always
  filtered by the signed-in user.
- **Harness.** A LangGraph graph (`guard -> runTests -> diagnose -> recall -> ground -> remember -> writeReport`)
  with rules enforced in code and tests: every tool call has a time limit and is logged; a failed tool is
  marked and the run continues; the verdict, sources and repeat counts come from tools, and the model only
  words the advice; code that uses system or network APIs is never run; with no AI key the report is built
  from the tool results alone and says so.

API: `POST /api/v1/coach` and `POST /api/v1/coach/stream` (SSE, one `agent_progress` event per step). Both need a login.

Limits, stated plainly: without an AI key the bug diagnosis is rule-based (from the failing test and the
sandbox error) and the complexity is a labelled rough estimate; if the sandbox is off the report says
"Not run" and never "Verified".

---

## 2. Engineering Philosophy & Problem vs. Solution

| Limitation in Basic RAG Chatbots | Platform Solution |
| :--- | :--- |
| **Static vendor lock-in & split databases** | **PostgreSQL-first architecture** (`pgvector` + `tsvector` + relational state in one Docker service), with no second vector database to run. |
| **Fixed character windows break code & proofs** | **Structure-aware & AST-friendly code chunkers** (`structureChunker.js`, `codeChunker.js`) maintain headings, pages, functions, and parent-child hierarchies. |
| **Dense-only retrieval misses exact Big-O/algo names** | **Hybrid Search + Reciprocal Rank Fusion (`k=60`)** combines cosine HNSW vectors with OR-tokenized `tsvector` lexical ranking, overlap reranking, and diversity caps. |
| **All users share one flat index** | **Tenant & Visibility Scoping (`shared` vs. `private`):** Every query filters by `(d.visibility = 'shared' OR d.owner_user_id = $userId)`. Private notes, GitHub syncs, and past submissions stay isolated per user. |
| **No feedback loop on repeated bugs or forgotten topics** | **Long-Term Learner Memory + SM-2 Spaced Repetition:** Classifies recurring bugs (`integer_overflow`, `off_by_one`, `unvisited_cycles`, etc.), injects weak-area alerts into `buildAgentContext`, and schedules daily RAG micro-quizzes. |
| **Hallucinated citations & fake runtime claims** | **`verifyCitations` + `applyOutputGuardrail`:** Strips fabricated `[ID]` citations, scrubs leaked secrets/PII, and forbids claiming runtime pass status unless sandbox execution actually occurred. |

---

## 3. End-to-End RAG & GenAI Use Cases (19 Capabilities)

1. **Hybrid Shared Knowledge RAG (`docs/dsa.pdf`):** `211` indexed chunks across arrays, linked lists, trees, graphs, sorting, hashing, and dynamic programming with page/section citations.
2. **User-Scoped "Bring Your Own Notes" Private RAG:** Signed-in users upload personal `.pdf`, `.md`, `.txt`, `.cpp`, `.py`, `.java`, or `.js` files parsed, PII-scrubbed, chunked, embedded, and queried strictly under `owner_user_id`.
3. **GitHub Solution Repo Connector ("Chat with My DSA Repo"):** `GitHubRepoConnector` syncs public GitHub repositories (`api.github.com` tree + raw content) into private user RAG chunks for cross-problem lookup.
4. **Past-Submissions Memory RAG ("How I Solved This Before"):** Passed sandbox validations and manually bookmarked Workspace solutions are indexed (`doc_type = 'submission'`) and automatically surfaced as **"Reuse"** matches on similar future problems.
5. **"Problems Like This" Similarity Recommender:** Embeds `dsa_problems.statement_embedding` in pgvector to recommend Top 3 related problems ordered along an Easy -> Medium -> Hard progression ladder (`warm-up`, `peer`, `step-up`).
6. **Contextual Starter Template Injection:** Queries user private code chunks + `templateLibrary.js` boilerplate (`Binary Search`, `Sliding Window`, `DSU`, `1D DP`) matching the active problem and selected language (`Python`, `C++17`, `Java 21`, `JS`).
7. **RAG-Grounded Progressive Hints:** Even freshly imported Codeforces/LeetCode problems trigger hybrid `pgvector` retrieval before generating non-spoiler Level 1/2/3 hints with source citations.
8. **Anti-Spoiler Editorial-Slice RAG:** Splits pasted editorials into chunks, vector-matches against the learner's current buggy Workspace code, and reveals **only the single missing invariant/lemma** instead of spoiling the entire editorial.
9. **Parallel Dual-Retrieval "Concept Compare" Mode (`X vs Y`):** Detects comparative queries (e.g., *"Dijkstra vs Bellman-Ford"*), fans out two parallel `Promise.all` `pgvector` searches, and renders a source-cited Markdown comparison table.
10. **Spaced-Repetition RAG Micro-Quizzes & Bug-Hunt Drills:** Generates interactive 4-option MCQs or buggy-code drills on `/knowledge` from the learner's due-review topic and updates SM-2 intervals automatically.
11. **Multimodal Vision RAG:** Accepts PNG/JPEG/WEBP whiteboard photos, graph diagrams, DP tables, or screenshots via file picker or Ctrl+V paste, extracts structured constraints (`visionExtractor`), neutralizes embedded prompt injection, and routes into retrieval + solver.
12. **Long-Term Learner Memory Profile Injection:** Summarizes topic accuracy, due reviews, and recurring bug classes into `buildAgentContext` so agent responses adapt to personal pitfalls.
13. **Tenant-Scoped Semantic Cache:** Matches repeated or paraphrased conceptual queries via pgvector/memory cosine similarity (`>= 0.94`) partitioned by `userId + language + hintMode + retrievalMode + noteCount`.
14. **Live SSE Streaming + In-Chat MCP Tools:** Streams node transitions (`agent_progress`) and tokens (`token`) live via `/api/v1/chat/stream`, alongside a Gemini-style **Tools** popup menu inside the chat composer.
15. **Problem Brief + Solve Path (retrieval before coding):** Opening a Workspace problem retrieves the pattern from the textbook, the learner's own notes, lessons and past solutions, and their repeated mistakes, then builds a cited step-by-step solve path (`core/briefingGraph.js`, `POST /api/v1/brief`). Fabricated citations are removed and steps carry no code by default.
16. **Lesson Write-Back (the library grows as you solve):** After a Coach run, **Save this lesson** indexes the missing idea, the bug type and its sources as a private `lesson` document (`POST /api/v1/lessons`). Later briefs and coach runs retrieve it as *My lesson*; one card per learner and problem.
17. **Mistake Memory (code-to-code retrieval over your own attempts):** Every Coach run is stored as a private `attempt` document. Later Coach runs and briefs retrieve your earlier attempts on other problems that went wrong the same way, with what fixed them (`core/mistakeMemory.js`, MCP tool `find_my_similar_mistakes`).
18. **Textbook Coverage Gate:** Retrieval keeps a textbook passage only if it names the problem's topic, and says *Not in your textbook* when none does, with a box to write the missing note into your library (`core/grounding.js`).
19. **My Revision Pack:** `/revision` (and MCP tool `build_my_revision_pack`) builds flashcards for due, weak and recently missed topics from your own lessons, your own wrong code and covered textbook passages, and records how you did in SM-2 (`GET /api/v1/revision-pack`).
---

## 4. System Architecture & Diagrams

### 4.1 High-Level Platform Topology

```mermaid
flowchart TD
    subgraph Clients["Client Surfaces & Consumers"]
        SPA["React 19 + Vite 6 SPA\n(Chat + In-Chat MCP Tools, Workspace + Live Platforms Modal, Knowledge + Daily Drill)"]
        IDE["IDE / Claude Desktop\n(External MCP Client)"]
        CLI["Terminal CLI\n(core/cliQuery.js)"]
    end

    subgraph Edge["Production Edge & Local Dev Proxy"]
        CloudRun["GCP Cloud Run (live)\nAPI + SPA on one origin"]
        WAF["AWS WAFv2"] --> CF["Amazon CloudFront\n(/* -> S3, /api/* -> ALB)"]
        CF --> ALB["Application Load Balancer"]
        ViteProxy["Vite Dev Proxy (:3000)\n/api & /health -> :3001"] -. local dev .-> API
    end

    subgraph AppLayer["Application, Orchestration & AI Harness"]
        API["Express API v1 (backend/server.js)\nHelmet, CORS, 4MB Limit, Sanitizer, TraceID, JWT/RBAC, Hybrid RateLimiter"]
        MCP["MCP Stdio Server (backend/mcp-server.js)\n11 Zod Tools, Guardrails, Resources, Prompts"]
        Svc["DsaApplicationService (services/dsaService.js)\nSemantic Cache, Learner Memory, Private Notes, Submissions, Quiz, Editorial Slice"]
        Graph["9-Node LangGraph Swarm (core/multiAgentGraph.js)\nGuardrail -> Vision -> Intent -> Plan -> [Retrieve || Analyze] -> Solve -> Validate -> Synthesize"]
        Harness["LLM Harness (prompts/)\nVersioned Templates, ContextBuilder, KeyRotator, CircuitBreaker, Gemini + Stream"]
        Sandbox["Isolated Code Runner (execution/sandboxRunner.js)\nEphemeral Docker (--network=none, non-root, R/O rootfs)"]
        Worker["Background Ingestion Worker (ingestion/worker.js)\nSQS / PG SKIP LOCKED Queue"]
    end

    subgraph DataLayer["Persistence, Caching & External APIs"]
        PG[("PostgreSQL 16 + pgvector 0.8.6 (17 Tables)\nHNSW Vectors, tsvector GIN, Checkpoints, Learner Memory, Semantic Cache, Users")]
        Redis[("Redis 7 / ElastiCache\nExact Cache + Atomic Rate Limiter")]
        SQS["Queue Backend\n(PG Local Queue / AWS SQS FIFO)"]
        Gemini["Google Gemini API (rotated keys) or Vertex AI\n(gemini-2.5-flash, gemini-3-flash-preview, gemini-embedding-001)"]
        ExtAPIs["Public Platform APIs\n(Codeforces REST API + GitHub REST API + Canonical LeetCode URLs)"]
    end

    SPA --> WAF
    SPA --> CloudRun
    CloudRun --> API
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
    Svc --> ExtAPIs
    Graph --> Harness
    Graph --> PG
    Graph --> Sandbox
    Harness --> Gemini
    Worker --> SQS
    Worker --> PG
    Worker --> Gemini
```

### 4.2 9-Node LangGraph Multi-Agent Orchestration

```mermaid
flowchart TD
    StartNode([START]) --> Guard["0. inputGuardrail\nJailbreak, Prompt Injection, Exploit & PII Check"]

    Guard -->|blocked| EndBlocked([END - Safe Refusal, 0 LLM Tokens])
    Guard -->|has imageAttachment| Vision["0.5. visionExtractor\nGemini Multimodal Extract + Untrusted Sanitization"]
    Guard -->|text / code only| Intent["1. intentClassifier\nZod Routing & Grounding Policy"]
    Vision --> Intent

    Intent --> Planner["2. queryPlanner\nConstraints, Topics, Compare A vs B Detection"]

    Planner -->|retrieval + code analysis only| ParallelBoth["Parallel Superstep\nretrievalAgent || codeAnalyzer"]
    Planner -->|needs retrieval| Retrieval["3. retrievalAgent\nSingle or Parallel Dual-Compare pgvector + FTS + RRF + Private Notes"]
    Planner -->|needs code analysis only| Analyzer["5. codeAnalyzer\nBug Detection, Edge Cases, Big-O Complexity"]
    Planner -->|problem solver direct| Solver["4. problemSolver\nPatterns, Trade-offs, Hint-First or Implementation"]
    Planner -->|fallback| Synth["7. synthesizer\nSSE Token Stream + Output Guardrail + Checkpoints"]

    ParallelBoth --> Validator["6. validator\nStatic Bounds Check + Optional Docker Sandbox + Auto-Save Pass"]
    Retrieval -->|needs solver| Solver
    Retrieval -->|needs validation| Validator
    Retrieval -->|otherwise| Synth

    Solver -->|needs code analysis| Analyzer
    Solver -->|needs validation| Validator
    Solver -->|otherwise| Synth

    Analyzer -->|needs validation| Validator
    Analyzer -->|otherwise| Synth

    Validator --> Synth
    Synth --> EndDone([END])
```

### 4.3 End-to-End Request Wiring & Lifecycle Sequence

Every request from React (`GeminiChatView`, `ProblemSolverWorkspace`, `KnowledgeExplorer`) follows this exact backend path:

1. **HTTP Transport & Security Middleware (`backend/server.js`):**
   - `helmet` -> `cors` (origin allowlist) -> `express.json({ limit: '4mb' })` -> `traceMiddleware` (`X-Trace-Id` + structured request telemetry) -> `requestSanitizerMiddleware` (strips `<script>` and injection strings) -> `createAuthMiddleware` (resolves `x-api-key` or `Bearer JWT` via `authService.verifyAccessToken`) -> `apiRateLimiter` (Redis `MULTI INCR` or memory fallback keyed by `user:<id>` or IP).
2. **Pre-Graph Intelligence Layer (`services/dsaService.js -> chatOrSolve`):**
   - Checks **Semantic Cache** eligibility (no code mutation, no image upload, passes guardrail) and computes a query embedding scoped strictly by `userId + language + hintMode + revealSolution + retrievalMode + noteCount`. On cosine match `>= 0.94`, emits `semanticCache` progress + instant response with `0` LLM calls.
   - Loads compressed `conversationSummary` from `PgCheckpointer`, compact `learnerProfileText` (`Weak topics + Recurring bugs + Due reviews`) from `LearnerMemoryService`, and top private note/submission candidates (`_searchPrivateMemoryNotes`).
3. **Graph Execution (`core/multiAgentGraph.js`):**
   - Runs conditional/parallel `StateGraph` nodes, streaming `node_start`, `node_complete`, and `token` deltas over SSE (`POST /api/v1/chat/stream`), enforces `applyOutputGuardrail` on completion, and saves conversation turns & checkpoints in PostgreSQL.
4. **Post-Response Learning & Caching (`services/dsaService.js`):**
   - Persists structured execution row to `audit_logs`.
   - Extracts practiced topics (`queryPlan.topics`, `visionExtraction`, `recognizedPatterns`, retrieved chunk topics, or keyword heuristic) + detected bug classes (`classifyBugPatterns`) and updates `learner_topic_memory` via SM-2 scheduling.
   - Writes successful cache-eligible answers into PostgreSQL `semantic_cache` (`vector(768)`) and in-memory semantic LRU.

### 4.4 Complete 17-Table PostgreSQL + pgvector ER Diagram

```mermaid
erDiagram
    USERS ||--o{ REVOKED_TOKENS : "revokes jti"
    USERS ||--o{ CONVERSATIONS : "owns thread"
    USERS ||--o{ LEARNER_TOPIC_MEMORY : "tracks SM-2 & bugs"
    CONVERSATIONS ||--o{ CONVERSATION_TURNS : "logs turns"
    CONVERSATIONS ||--o{ LANGGRAPH_CHECKPOINTS : "checkpoints state"

    SOURCES ||--o{ DOCUMENTS : "produces"
    SOURCES ||--o{ SYNC_CHECKPOINTS : "checkpoints cursor"
    SOURCES ||--o{ INGESTION_JOBS : "queues jobs"
    DOCUMENTS ||--o{ PARENT_SECTIONS : "groups sections"
    DOCUMENTS ||--o{ CHUNKS : "embeds child chunks"
    PARENT_SECTIONS ||--o{ CHUNKS : "expands context"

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
        text source_type "pdf|markdown|codeforces|url|github"
        text connector_type
        text uri
        text license
    }
    DOCUMENTS {
        uuid id PK
        uuid source_id FK
        text external_id
        text title
        text doc_type "textbook|code|note|submission|problem"
        text content_hash
        int version
        text language
        text owner_user_id "Migration 006 tenant isolation"
        text visibility "shared | private"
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
        text chunk_type "prose|code|table|pseudocode"
        vector_768 embedding "HNSW cosine index"
        tsvector tsv "STORED GIN index"
        text embedding_model
        boolean is_deleted
    }
    DSA_PROBLEMS {
        uuid id PK
        text problem_key UK
        text title
        text source_platform "curated|codeforces|leetcode"
        text difficulty "easy|medium|hard"
        int rating
        jsonb topics
        jsonb hints
        jsonb test_cases
        vector_768 statement_embedding "Migration 007 HNSW"
    }
    LEARNER_TOPIC_MEMORY {
        text user_id PK
        text topic PK
        int attempts
        int successes
        float accuracy
        jsonb recurring_bugs
        jsonb bug_counts
        float ease_factor "SM-2 EF"
        int interval_days
        int repetitions
        timestamptz next_review_at
    }
    SEMANTIC_CACHE {
        uuid id PK
        text cache_key UK
        text scope_key "u:userId:lang:hint:mode"
        text query_text
        vector_768 embedding "HNSW cosine"
        jsonb response_payload
        int hit_count
        timestamptz expires_at
    }
```

---

## 5. Database Structure, Schema & Migrations Reference (001–013)

All schema changes run idempotently via `node db/migrate.js` (`npm run migrate`) and are tracked in **`migrations_history`**. Live local database verified with PostgreSQL 16 + **`pgvector 0.8.6`**, **`13/13` applied migrations**, **`34` base tables** (`33` application tables + `migrations_history`) + **`mv_leaderboard_rankings`**, **`20` seeded + platform problems**, **`8` company tracks**, **`47` company-question mappings**, and **`10` cheat sheets**.

| Migration | Schema Objects Added |
| :--- | :--- |
| [`001_init_pgvector.sql`](db/migrations/001_init_pgvector.sql) | Enables `vector` & `pgcrypto`. Creates `sources`, `documents`, `parent_sections`, `chunks` (`vector(768)`, constraint `chk_embedding_dim_768`, HNSW index `idx_chunks_embedding_hnsw` with `m=16, ef_construction=64`, stored `tsvector` + GIN `idx_chunks_tsv_gin`), `sync_checkpoints`, `ingestion_jobs`. |
| [`002_conversations_and_audit.sql`](db/migrations/002_conversations_and_audit.sql) | Creates `conversations`, `conversation_turns`, `langgraph_checkpoints`, `audit_logs`, `dsa_problems`, `evaluation_runs`. |
| [`003_seed_dsa_catalog.sql`](db/migrations/003_seed_dsa_catalog.sql) | Seeds 5 core catalog problems (`two-sum`, `binary-search`, `valid-parentheses`, `knapsack-01`, `merge-intervals`) with hints and deterministic test cases. |
| [`004_users_auth_rbac.sql`](db/migrations/004_users_auth_rbac.sql) | Creates `users` (`LOWER(email)` unique index, `role`), `revoked_tokens`, `idx_conversations_user_updated`, `audit_logs.user_id`, `ingestion_jobs.triggered_by`. |
| [`005_seed_platform_problems.sql`](db/migrations/005_seed_platform_problems.sql) | Seeds 5 classic/platform problems (`maximum-subarray`, `coin-change`, `longest-increasing-subsequence`, `course-schedule`, `number-of-islands`) and enriches canonical URLs. |
| [`006_tenant_rag_memory_cache.sql`](db/migrations/006_tenant_rag_memory_cache.sql) | Adds `documents.owner_user_id`, `documents.visibility` (`'shared' \| 'private'`), index `idx_documents_visibility_owner`; creates `learner_topic_memory` (composite PK `(user_id, topic)`) and `semantic_cache` (`vector(768)` HNSW + `(scope_key, expires_at)` index). |
| [`007_advanced_rag_usecases.sql`](db/migrations/007_advanced_rag_usecases.sql) | Adds `dsa_problems.statement_embedding vector(768)` + HNSW index `idx_dsa_problems_embedding_hnsw` for cosine problem similarity recommendations. |
| [`008_subscriptions_rbac_companies_leaderboard.sql`](db/migrations/008_subscriptions_rbac_companies_leaderboard.sql) | Expands `users.role` to `('user','mentor','admin')`; adds `display_handle`, `show_on_leaderboard`, `target_company_slug`, `xp_total`, `streak_days`, `longest_streak`, `last_active_date`. Creates `subscriptions`, `billing_events`, `usage_daily`, `companies`, `company_questions`, `cheat_sheets`, `user_company_progress`, `user_xp_events`. |
| [`009_seed_companies_and_cheatsheets.sql`](db/migrations/009_seed_companies_and_cheatsheets.sql) | Seeds 8 more canonical DSA problems (`trapping-rain-water`, `lru-cache`, `rotting-oranges`, `word-break`, `sliding-window-maximum`, `meeting-rooms-ii`, `kth-largest-element`, `median-of-two-sorted-arrays`), 8 company tracks (Google, Amazon, Meta, Microsoft, Apple, Atlassian, Uber, Stripe), 47 company-question mappings, and 10 Markdown cheat sheets. |
| [`010_razorpay_sandbox_provider.sql`](db/migrations/010_razorpay_sandbox_provider.sql) | Extends `subscriptions.provider` CHECK constraint to `('demo', 'stripe', 'razorpay_sandbox', 'razorpay', 'admin_grant')`. |
| [`011_subscription_expiry_state.sql`](db/migrations/011_subscription_expiry_state.sql) | Extends `subscriptions.status` CHECK constraint to `('active', 'trialing', 'past_due', 'canceled', 'expired')` and adds partial index `idx_subscriptions_expiring` for fast automatic expiry sweeps. |
| [`012_production_system_design.sql`](db/migrations/012_production_system_design.sql) | Adds `ai_usage_ledger` (exact integer micro-USD FinOps), `outbox_events` (`SKIP LOCKED` + backoff/DLQ), `webhook_dlq`, `admin_audit_trail` (SHA-256 hash chain + immutable `BEFORE UPDATE OR DELETE` trigger), `system_feature_flags` (6 kill switches), `refresh_tokens` (RFC 9700 rotating tokens + `family_id`), `organizations` + `org_memberships`, and expand-contract RLS helper `app_tenant_allows()` + policies on `documents`, `conversations`, `user_company_progress`, and `learner_topic_memory`. |
| [`013_system_design_completion.sql`](db/migrations/013_system_design_completion.sql) | Completes RLS on `chunks` and `conversation_turns`; adds `chunks.visibility` sync trigger + partial HNSW indexes (`idx_chunks_embedding_shared_hnsw`, `idx_chunks_embedding_private_hnsw`); adds `ai_usage_ledger.cached_tokens`, `mcp_tokens` (SHA-256 hashed scoped remote MCP tokens), and `mv_leaderboard_rankings` materialized view with unique index for concurrent refresh. |

### 5.1 Knowledge Corpus & Tenant-Scoped Private RAG Tables
- **`sources`**: Registered ingestion origins (`source_key`, `source_type`, `connector_type`, `uri`, `license`, `attribution`, `config`, `status`, `last_synced_at`).
- **`documents`**: Deduplicated versioned records keyed by `(source_id, external_id)` with `content_hash`, `version`, `doc_type` (`textbook | code | note | submission | problem`), `language`, `difficulty`, `topics` (GIN), `owner_user_id`, `visibility` (`shared | private`), and soft-delete flag `is_deleted`.
- **`parent_sections`**: Coarse structural parent headings/pages joined back onto child hits during context expansion (`ENABLE_PARENT_EXPANSION=true`).
- **`chunks`**: Searchable vector + lexical leaves (`chunk_key`, `chunk_type`, `embedding vector(768)`, generated `tsv tsvector`, `embedding_model`, `embedding_model_version`, `token_count`, `metadata` GIN).

### 5.2 Conversation State, LangGraph Checkpoints & Audit Tables
- **`conversations` & `conversation_turns`**: Persists user-owned threads (`id`, `user_id`, `title`, `mode`, `preferred_language`, `summary`) and turn-by-turn messages with grounded citations & metadata.
- **`langgraph_checkpoints`**: Keyed by `(thread_id, checkpoint_ns, checkpoint_id)` storing compact rolling state snapshots without bloating context windows.
- **`audit_logs` & `evaluation_runs`**: Persists `trace_id`, actor (`API`, `MCP_Server`, `LangGraph`, `Sandbox`, `Ingestion`), duration, token usage, scrubbed previews, and benchmark reports.

### 5.3 Authentication, RBAC, Learner Memory & Semantic Cache Tables
- **`users` & `revoked_tokens`**: Stores `scrypt`-hashed credentials and explicit logout `jti` revocations checked on every authenticated request.
- **`learner_topic_memory`**: Composite key `(user_id, topic)` recording `attempts`, `successes`, `accuracy`, `recurring_bugs`, `bug_counts`, SM-2 `ease_factor`, `interval_days`, `repetitions`, `last_quality`, and `next_review_at`.
- **`semantic_cache`**: Caches repeatable conceptual answers with `embedding vector(768)` and `scope_key` to avoid cross-tenant leakage.

### 5.4 Problem Catalog & Vector Similarity Table
- **`dsa_problems`**: Stores curated + imported LeetCode/Codeforces problems (`problem_key`, `source_platform`, `source_url`, `difficulty`, `rating`, `topics`, `statement`, `constraints_text`, `hints`, `test_cases`, and `statement_embedding vector(768)`).

### 5.5 Subscriptions, Billing, Usage Quotas, Company Prep & Leaderboard Tables
- **`subscriptions`**: One row per user (`plan_tier`: `free | pro | elite`, `billing_cycle`: `none | monthly | annual`, `status`: `active | trialing | past_due | canceled | expired`, `provider`: `demo | stripe | razorpay_sandbox | razorpay | admin_grant`, `current_period_start`, `current_period_end`, `cancel_at_period_end`).
- **`billing_events`**: Idempotent ledger (`event_key UNIQUE`) tracking `order_created`, `checkout_completed`, `payment_failed`, `plan_downgraded`, `plan_expired`, `canceled`, `admin_grant`, and `webhook_received`.
- **`usage_daily`**: Atomic quota counters keyed by `(user_id, usage_date, metric)` covering `chat_messages`, `vision_images`, `coach_runs`, `brief_runs`, `sandbox_runs`, `advisor_runs`, and weekly `github_syncs`.
- **`companies` & `company_questions`**: 8 curated interview blueprints (`interview_rounds`, `topic_weights`, `time_complexity_bar`, `min_plan`) mapped to `dsa_problems` (`round_type`, `priority`, `frequency_tier`, `company_note`).
- **`cheat_sheets`**: 10 Markdown pattern, company-specific, and checklist sheets with `complexity_table` and `min_plan`.
- **`user_company_progress`**: Per-user problem tracking (`todo | in_progress | solved`, `confidence`, `notes`, `solved_at`).
- **`user_xp_events`**: Anti-farming idempotent XP ledger (`event_key UNIQUE`, `xp`, `company_slug`, `created_at`) powering all-time/monthly/weekly rankings.

---

## 6. Backend Wiring & Service Architecture

### 6.1 Express Request Middleware Chain
Every incoming API request traverses [`backend/server.js`](backend/server.js) in strict order:
1. `helmet` security headers & strict `cors` allowlist validation.
2. `express.json({ limit: config.requestBodyLimit })` (`4mb` default to support image/PDF uploads alongside field-level Zod caps).
3. `traceMiddleware` assigns `X-Trace-Id` and logs HTTP latency/status/tenant telemetry via Winston.
4. `requestSanitizerMiddleware` strips `<script>` tags, `javascript:` URIs, event handlers, and null bytes.
5. `createAuthMiddleware` verifies `x-api-key` or `Bearer JWT` (against signature + expiry + `revoked_tokens`).
6. `apiRateLimiter` enforces atomic Redis or memory rate limits (`60` req / `60s` per `user:<id>` or IP).
7. Route Zod validation -> `dsaService` / `platformService` / `authService` -> `errorHandlerMiddleware`.

### 6.2 Unified Service Layer (`services/dsaService.js`)
`DsaApplicationService` encapsulates all core business logic so REST routes, SSE streams, MCP tools, and CLI commands never diverge:
- `_indexPrivateDocument`: Single shared ingestion helper used by `uploadPersonalNote`, `saveSubmissionMemory`, and `syncGitHubRepoNotes` (PII redaction -> code/structure chunking -> batch embedding with fallback -> PostgreSQL upsert with `visibility: 'private'` + tenant-isolated in-memory mirror).
- `chatOrSolve`: Semantic cache lookup -> checkpoint/learner-memory/private-notes hydration -> `createMultiAgentSwarm` execution -> audit log + SM-2 memory update + semantic cache population.
- `queryKnowledgeBase`: Tenant-filtered hybrid retrieval with exact Redis/memory caching and automatic degradation to PostgreSQL `lexical` FTS if the embedding provider errors.
- `getProblemContext`: Parallel `Promise.all` hydrating `problem`, `relatedKnowledge`, `similarProblems`, `pastSubmissions`, and `starterTemplates`.
- `generateProgressiveHints`, `analyzeCode`, `validateSolution`, `generateMicroQuiz`, `sliceEditorialHint`.

### 6.3 Multi-Tenant Private RAG & Semantic Cache Isolation
`buildMetadataFilterSql(filters, startIdx)` in [`db/vectorStore.js`](db/vectorStore.js) always injects visibility rules at SQL compile time:
- **`visibility = 'private'` + `userId`**: `(d.visibility = 'private' AND d.owner_user_id = $idx)`
- **Authenticated `userId`**: `(d.visibility = 'shared' OR d.visibility IS NULL OR (d.visibility = 'private' AND d.owner_user_id = $idx))`
- **Anonymous**: `(d.visibility = 'shared' OR d.visibility IS NULL)`

Semantic Cache lookups partition by `scopeKey = u:${userId}:lang:${lang}:hint:${hintMode}:rev:${reveal}:ret:${mode}:n:${noteCount}` so one user's private notes or hint settings never contaminate another user's cached answer.

Only complete answers the model wrote are cached (`answerSource === 'model'`). A rule-based fallback (model busy, every key out of quota) or an answer cut off mid-stream is never cached, so one bad moment is not served to everyone asking a similar question for the next `SEMANTIC_CACHE_TTL_SECONDS`.

### 6.4 Spaced Repetition (SM-2) & Bug Taxonomy Engine
Implemented in [`services/learnerMemoryService.js`](services/learnerMemoryService.js):
- `classifyBugPatterns` scans `logicalBugs`, `submittedCode`, and validation notes for 7 recurring DSA failure patterns: `integer_overflow`, `off_by_one`, `one_based_indexing`, `unvisited_cycles`, `missing_base_case`, `tle_bruteforce`, `state_mutation`.
- `computeNextSpacedReview` implements SuperMemo SM-2 (`quality` 0–5, ease factor bounded `>= 1.3`, intervals 1d -> 6d -> `round(interval * EF)`).
- `getLearnerProfile` produces a compact `summaryText` injected into [`prompts/contextBuilder.js`](prompts/contextBuilder.js).

### 6.5 Live Competitive Programming Platform Integration
Implemented in [`services/platformService.js`](services/platformService.js):
- **Codeforces Official Public REST API:** Queries `problemset.problems` and `contest.list?gym=false` with throttling (`1.2s` minimum spacing), tag/rating/keyword filtering, and 5-minute caching.
- **Canonical LeetCode URL Importer (`normalizeLeetCodeUrl`):** Blocks SSRF hosts (`localhost`, RFC1918, `::1`) and undocumented `leetcode.com/graphql` scraping; derives canonical slugs/titles and stores user-provided notes cleanly in `dsa_problems`.

---

## 7. Hybrid Retrieval & Ingestion Pipeline

### 7.1 Pluggable Source Connectors (5 Backends)
Registered in [`ingestion/connectors/registry.js`](ingestion/connectors/registry.js):
1. `pdf` (`pdfConnector.js`): Page-preserving loader for textbooks such as `docs/dsa.pdf`.
2. `markdown` (`markdownConnector.js`): Markdown docs, cheat sheets, and local technical notes.
3. `codeforces` (`codeforcesConnector.js`): Authorized Codeforces problem metadata & tags connector.
4. `url` (`urlConnector.js`): SSRF-safe external document fetcher.
5. `github` (`githubConnector.js`): GitHub Public REST API recursive tree + raw blob fetcher (`github.com` allowlist, `.cpp/.cc/.h/.py/.java/.js/.ts/.md/.txt` filter, max `25` files / `150KB` per file).

### 7.2 Structure-Aware & Code-Aware Chunking
- **`structureChunker.js`**: Preserves `#/##/###` section boundaries, page ranges (`page_start`, `page_end`), prose, pseudocode, and tables, creating `parent_sections` alongside overlapping child chunks.
- **`codeChunker.js`**: Groups functions, classes, structs, and preceding comments cleanly under `chunkType = 'code'`.

### 7.3 Dense HNSW + Sparse `tsvector` GIN + RRF Fusion
Implemented in [`db/vectorStore.js`](db/vectorStore.js):
1. Runs `denseSearch` (`1 - (c.embedding <=> $1::vector)`) over `idx_chunks_embedding_hnsw` and `lexicalSearch` (`ts_rank_cd(c.tsv, to_tsquery('english', $1))` via `buildSanitizedTsQuery`) concurrently.
2. Merges rankings with **Reciprocal Rank Fusion (`fuseRrfResults`)**: $\text{RRF}(d) = \sum \frac{1}{60 + \text{rank}_r(d)}$.
3. Runs `rerankAndDiversify` to boost exact query term matches, deduplicate by `contentHash`, cap chunks per document (`maxPerDocument = 3`), and attach `parentContent`.

### 7.4 Gemini Access: Key Rotation by Limits, Vertex AI & `CircuitBreaker`

[`core/utils/genaiClient.js`](core/utils/genaiClient.js) decides how the app reaches Gemini; the chat harness
([`prompts/llmHarness.js`](prompts/llmHarness.js)) and the embedding provider
([`ingestion/embeddings/embeddingProvider.js`](ingestion/embeddings/embeddingProvider.js)) both use it.

| Mode | Turned on by | Credentials |
| :--- | :--- | :--- |
| **Gemini API keys** (default, used live) | `GEMINI_API_KEY=key1,key2,...` | The keys, rotated by `KeyRotator` |
| **Vertex AI** | `GOOGLE_GENAI_USE_VERTEXAI=true` + `GOOGLE_CLOUD_PROJECT` | The runtime's Google identity (Cloud Run service account / ADC); no key |

**Key rotation follows each key's limits** (`KeyRotator` + `classifyKeyFailure`):

| Situation | What happens to that key |
| :--- | :--- |
| Normal | Each call goes to the next key in turn (#1 -> #2 -> #3 -> #4 -> #1) |
| Per-minute limit (`429`) | Benched until the reset time Google returns (`retry in Ns` / `retryDelay`, else 20 s); the retry goes straight to the next free key |
| Daily quota used up (`...PerDay...`) | Benched for 1 hour |
| Key rejected (invalid, disabled, `401`/`403`) | Benched for 10 minutes |
| Model busy (`503`), timeout | Not the key's fault: the key stays in; the retry uses the next key and alternates to the fallback model |
| Every key benched (or the single Vertex credential is refused) | Gives up at once (no pointless retries) and the app answers with its rule-based fallback |

- `LLM_MAX_RETRIES` (default `4` in `.env.example`) is the attempts per model call, so one call can try every key. Attempts alternate between `GEMINI_MODEL` (`gemini-2.5-flash`) and `GEMINI_FALLBACK_MODEL` (`gemini-3-flash-preview`; `gemini-2.0-flash` is retired), then the optional OpenAI-compatible fallback, behind a stateful `CircuitBreaker`.
- Key calls use the Gemini API `v1beta` (`GEMINI_API_VERSION`): the preview fallback model is not served on `v1`.
- Gemini 3 models think before answering and thinking counts against `maxOutputTokens`; `LLM_THINKING_LEVEL=LOW` leaves room for the answer.
- Embeddings: vectors are checked to be exactly `768` long (`validateEmbeddingVector`) and tagged with `embedding_model` + `embedding_model_version`. After changing the embedding model, re-index (`npm run index -- --full`).
- Vertex AI notes (measured on the GCP project): Gemini 3 preview models are served only from `GOOGLE_CLOUD_LOCATION=global`; `gemini-embedding-001` goes through `:embedContent`, which needs a different location (`VERTEX_EMBEDDING_LOCATION`) or `text-embedding-005`; and Vertex refuses Gemini text generation on billing accounts that are not fully paid (*"Access requires an eligible paid billing account"*).

---

## 8. LangGraph Swarm Nodes, Streaming & Vision Extraction

### 8.1 Shared Typed State (`SwarmState`)
Tracks inputs (`userQuery`, `submittedCode`, `language`, `hintMode`, `revealSolution`, `executeCode`, `problemKey`, `filters`, `retrievalMode`, `imageAttachment`), intermediate reasoning (`guardrailReport`, `visionExtraction`, `intentClassification`, `queryPlan`, `compareEntities`, `retrievedChunks`, `privateNoteCandidates`, `problemSolution`, `codeAnalysis`, `validationResult`), memory/outputs (`conversationSummary`, `learnerProfileText`, `citations`, `finalAnswer`, `answerSource`: `model` / `model_partial` / `fallback`), and budget reducers (`cumulativeTokens`, `modelCalls`, `agentTrace`).

### 8.2 Node Contracts & Conditional/Parallel Routing
- **`inputGuardrail`**: Pre-LLM security/jailbreak/secret/SSRF check (`0` LLM tokens if blocked).
- **`visionExtractor`**: Runs when `imageAttachment` (`image/png|jpeg|webp`) is attached; sends `inlineData` to Gemini, extracts structured DSA constraints/diagrams (`VisionExtractionSchema`), neutralizes prompt injections, and merges extracted context into `userQuery`.
- **`intentClassifier`**: Classifies into `CONCEPTUAL_DSA`, `PROBLEM_SOLVING`, `CODE_ANALYSIS`, `DEBUGGING`, `PROBLEM_LOOKUP`, or `MULTI_CAPABILITY` (with deterministic `heuristicIntentFallback`).
- **`queryPlanner`**: Rewrites queries and detects `"X vs Y"` pairs (`detectCompareEntities`).
- **`retrievalAgent`**: Runs single hybrid search OR dual parallel `Promise.all` compare searches, plus merges tenant-scoped `privateNoteCandidates`.
- **`problemSolver` / `codeAnalyzer` / `validator`**: Fans out `['retrievalAgent', 'codeAnalyzer']` in parallel when appropriate; validates complexity bounds and runs isolated Docker sandbox when enabled (auto-saving passing code to Past-Submissions Memory RAG).
- **`synthesizer`**: Produces grounded Markdown (including structured GFM comparison tables when `compareEntities.length === 2`), enforces output guardrails, and saves conversation turns & checkpoints.

### 8.3 Live SSE Token & Stage Streaming
`LLMHarness.generateStream` uses `ai.models.generateContentStream` (`@google/genai`) and emits live events over `POST /api/v1/chat/stream`:
- `event: start` — stream initialized with `traceId` & `threadId`
- `event: agent_progress` — live `node_start` and `node_complete` transitions (e.g., `Vision Extract`, `Hybrid RAG (6 chunks)`, `Semantic Cache`)
- `event: token` — real-time incremental text deltas
- `event: complete` — finalized grounded response, `citations`, `cacheHit`, and `guardrailReport`
- `event: error` — graceful stream error notification

The browser shows the `token` text while it streams, then replaces it with `complete.answer`.

### 8.4 When a Stream Breaks Part-Way

Gemini can stop a streamed answer part-way (e.g. `503` *"This model is currently experiencing high demand"*).
The harness never retries a stream that has already sent text (that would show two different answers), so the
`synthesizer` node handles it:

1. **Ask again without streaming.** `llm.generate()` retries on the next key and the fallback model; the full
   answer arrives in the `complete` event and replaces the partial text on screen.
2. **If that also fails,** keep what the model already wrote and add a note: *"The AI service stopped part-way
   through this answer. Ask again for the full answer."* (`answerSource = 'model_partial'`).
3. Only when the model wrote nothing does the rule-based answer (headings, approach, complexity, sources) appear.

Before this, a broken stream was replaced by the rule-based answer, which for a plain question is little more than
the source list ("the answer appeared, then turned into citations"). Covered by
[`tests/unit/streamRecovery.test.js`](tests/unit/streamRecovery.test.js).

---

## 9. AI Guardrails, Security, Auth & Sandbox Execution

- **Prompt Injection & Secret Protection ([`prompts/guardrails.js`](prompts/guardrails.js)):** Blocks jailbreaks (`ignore previous instructions`, system prompt/secret exfiltration, OS exploit attempts) before LLM calls; wraps all external text/code/chunks inside `<untrusted_*>` tags ([`prompts/contextBuilder.js`](prompts/contextBuilder.js)); strips fabricated `[source:chunk]` citations (`verifyCitations`), scrubs leaked keys (`AIza*`, `AQ.*`, `sk-*`, PII), and injects an explicit static-only verification notice if runtime execution was not executed.
- **Auth, Fail-Closed Config & RBAC ([`services/authService.js`](services/authService.js), [`config/index.js`](config/index.js), [`backend/middleware/auth.js`](backend/middleware/auth.js)):** Pure Node `crypto.scrypt` password hashing, `HS256` JWTs with `jti` revocation table (`revoked_tokens`), `user` vs `admin` roles, fail-closed startup guard (`SECURITY_CONFIG_ERROR`) when `NODE_ENV=production` lacks a non-default `JWT_SECRET`, and strict `403` ownership checks (`assertThreadAccess` + `ownerUserId` checkpoint metadata) across private threads, LangGraph checkpoints, notes, and submissions.
- **Web & Data Hardening ([`backend/middleware/securityHeaders.js`](backend/middleware/securityHeaders.js), [`core/pgCheckpointer.js`](core/pgCheckpointer.js), [`db/migrate.js`](db/migrate.js)):** A Content-Security-Policy with no inline scripts; CORS limited to the origins in `CORS_ORIGINS`; `/api/v1/stats` is admin-only; each chat thread has one owner and other users get `403`; code that uses system, network or environment APIs is never sent to the sandbox; LLM calls and streams have time limits (`LLM_TIMEOUT_MS`); the graph has a step limit (`LANGGRAPH_RECURSION_LIMIT`); migrations take a database lock so two pods cannot run them at once.
- **Isolated Code Sandbox ([`execution/sandboxRunner.js`](execution/sandboxRunner.js)):** Default safe `SANDBOX_MODE=disabled` (`static_only`). When `SANDBOX_MODE=docker`, spawns `--rm --network=none --read-only --cap-drop=ALL --security-opt=no-new-privileges --user=65534:65534 --memory=128m --cpus=0.5 --pids-limit=32` ephemeral containers (C++ gets at least 256 MB for the compiler) across `python:3.12-alpine`, `node:22-alpine`, `gcc:13-bookworm`, and `eclipse-temurin:21-jdk-alpine`. Compiled programs run from a small exec-only tmpfs; timed-out containers are killed and removed. Java/C++ solutions use a LeetCode-style `class Solution` with a `solve(...)` method, and pass/fail is decided outside the container from the program's output.

---

## 10. Model Context Protocol (MCP): In-Chat & Stdio IDE Integration

[`backend/mcp-server.js`](backend/mcp-server.js) exposes **16 Zod-validated tools** sharing `dsaService` (`40` req/min rate limiter, guardrails, output scrubbing, and `audit_logs` persistence):

1. `query_dsa_knowledge_base` — Hybrid dense + lexical search
2. `search_dsa_problems` — Catalog filter (`q`, `difficulty`, `topic`)
3. `get_problem_context` — Problem details + related RAG + similar problems
4. `analyze_algorithm_complexity` — Big-O time/space + optimization paths
5. `analyze_code` — Bug & edge-case debugging
6. `generate_progressive_hints` — Tiered non-spoiler Socratic hints
7. `validate_solution` — Sandbox / static validation
8. `find_my_past_solutions` — *(personal)* search your own solved submissions
9. `search_my_notes` — *(personal)* search your own uploaded notes, synced repos and saved lessons
10. `get_my_learning_profile` — *(personal)* weak topics, due reviews, repeated mistakes
11. `coach_my_attempt` — *(personal)* the full Coach run on your attempt (see [Coach me](#why-not-just-leetcode--a-chat-ai-coach-me))
12. `brief_me_on_problem` — the Problem Brief before you code: pattern, your library, your pitfalls and a cited solve path (textbook only without a user)
13. `find_my_similar_mistakes` — *(personal)* your earlier attempts on other problems that went wrong the same way, with what fixed them
14. `build_my_revision_pack` — *(personal)* flashcards for due, weak and recently missed topics from your own lessons and mistakes
15. `advise_company_prep` — *(personal)* Company Preparation Guide Agent tailoring a roadmap, drills & cheat sheets by plan tier
16. `get_cheat_sheet` — curated DSA pattern or company-specific Markdown cheat sheet respecting plan tier

All 16 tools are defined once in [`core/toolRegistry.js`](core/toolRegistry.js); the MCP server, the app and the Coach call the same code. Personal tools act only for one user: the signed-in user in the app, or `MCP_USER_ID` for the stdio server. Without it they refuse.

**Resources & Prompts:** `dsa://problems/catalog`, `dsa://architecture/overview`, `dsa_hint_first_tutor`, `dsa_code_review`.

### Two Ways to Use MCP Tools
1. **Directly in Chat UI (`Tools` button):** Click **Tools** inside the chat composer (`Auto | Knowledge Base Search | Search DSA Problems | Get Problem Context | Complexity Analyzer | Code Debugger | Progressive Hints | Validate Solution`) to run any MCP tool inline as a formatted Markdown card inside the conversation.
2. **External IDE / Claude Desktop (`stdio`):** Configure:
   ```json
   {
     "mcpServers": {
       "dsa-intelligence": {
         "command": "node",
         "args": ["/absolute/path/to/dsa-agent/backend/mcp-server.js"],
         "env": {
           "DATABASE_URL": "postgresql://postgres:postgres@127.0.0.1:5432/dsa_intelligence",
           "VECTOR_STORE_BACKEND": "pgvector",
           "SANDBOX_MODE": "disabled",
           "MCP_USER_ID": "<your user id, only if you want the personal tools>"
         }
       }
     }
   }
   ```

---

## 11. Express REST API v1 Complete Reference

Mounted under `/api/v1/*` with `/api/*` compatibility aliases (`X-Trace-Id` on every response):

### Health, Auth & Conversations
| Method | Endpoint | Auth | Purpose |
| :--- | :--- | :--- | :--- |
| `GET` | `/health/live` | Public | Process liveness probe (`uptimeSeconds`). |
| `GET` | `/health/ready` | Public | Live PostgreSQL + `pgvector` readiness (`200` ready / `503` degraded). |
| `GET` | `/api/v1/stats` | `admin` only | Chunk/document/problem counts, cache/queue/sandbox modes, metrics snapshot. |
| `POST` | `/api/v1/auth/register` | Public | Register (`scrypt` hash, returns `{ user, token }`; first user `admin`). |
| `POST` | `/api/v1/auth/login` | Public | Credential login returning HS256 JWT. |
| `POST` | `/api/v1/auth/logout` | Optional/JWT | Revokes `jti` in `revoked_tokens`. |
| `GET` | `/api/v1/auth/me` | `requireAuth` | Returns verified user claims + `authType`. |
| `GET` | `/api/v1/conversations` | `requireAuth` | Lists user threads (`admin` sees all). |
| `POST` | `/api/v1/conversations` | `requireAuth` | Creates new named thread (`mode`, `preferredLanguage`). |
| `GET` / `PATCH` / `DELETE` | `/api/v1/conversations/:threadId` | `requireAuth` | Load turn history, update title/mode/language, or delete thread (`403` cross-user). |

### Chat, Multimodal, MCP, Workspace & Knowledge RAG
| Method | Endpoint | Auth | Purpose |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/chat` | Optional/Req | Runs LangGraph swarm (accepts optional `imageAttachment`, `submittedCode`, `hintMode`). |
| `POST` | `/api/v1/chat/stream` | Optional/Req | SSE stream emitting `start`, `agent_progress`, `token`, `complete`, `error`. |
| `POST` | `/api/v1/mcp/query` | Optional/Req | Tenant-scoped hybrid/dense/lexical search (`postgresPgvectorStore` + cache). |
| `POST` | `/api/v1/mcp/analyze` | Optional/Req | Structured static bug & Big-O analysis (`CodeAnalysisSchema`). |
| `GET` | `/api/v1/problems` | Optional/Req | Search catalog (`q`, `difficulty`, `topic`, `limit`). |
| `GET` | `/api/v1/problems/:problemKey` | Optional/Req | Returns `{ problem, relatedKnowledge, similarProblems, pastSubmissions, starterTemplates }`. |
| `GET` | `/api/v1/problems/:problemKey/templates` | Optional/Req | Language-matched starter code from private RAG chunks + `templateLibrary.js`. |
| `POST` | `/api/v1/problems/:problemKey/editorial-slice` | Optional/Req | Anti-spoiler editorial matching against current code. |
| `POST` | `/api/v1/hints` | Optional/Req | RAG-grounded progressive hints (`hintLevel: 1..3`) with citations. |
| `POST` | `/api/v1/validate` | Optional/Req | Sandbox/static code check; auto-indexes passing code into Past-Submissions RAG. |
| `POST` | `/api/v1/coach` | `requireAuth` | Coach run on an attempt: returns `{ report, trail }` (tests, diagnosis, your notes/past solutions, citations, next review). |
| `POST` | `/api/v1/coach/stream` | `requireAuth` | Same run as SSE: `start`, one `agent_progress` per step, `complete`, `error`. |
| `POST` | `/api/v1/brief` | Optional/Req | Problem Brief before coding: returns `{ brief, trail }` (pattern, sources, your library, pitfalls, solve path, templates, ladder). Textbook only when anonymous. |
| `POST` | `/api/v1/brief/stream` | Optional/Req | Same brief as SSE: `start`, one `agent_progress` per step, `complete`, `error`. |
| `POST` | `/api/v1/lessons` | `requireAuth` | Lesson write-back: saves a coach report's missing idea as a private `lesson` document in your library. |
| `GET` | `/api/v1/revision-pack` | `requireAuth` | My Revision Pack: topics due, weak or recently missed, each with cards from your lesson, your past wrong code, and a covered textbook passage. |
| `POST` | `/api/v1/submissions/save` | `requireAuth` | Manually save Workspace solution into private `doc_type='submission'` index. |
| `GET` | `/api/v1/notes` | `requireAuth` | List user's private indexed notes, templates, and GitHub files. |
| `POST` | `/api/v1/notes/upload` | `requireAuth` | Upload personal `.pdf`, `.md`, `.txt`, or source code to private RAG. |
| `POST` | `/api/v1/notes/github-sync` | `requireAuth` | Sync public GitHub DSA repository files into user's private RAG. |
| `DELETE` | `/api/v1/notes/:documentId` | `requireAuth` | Soft-delete owned private note & its vector chunks. |
| `POST` | `/api/v1/knowledge/quiz` | Optional/Req | Generate SM-2 due-topic RAG micro-quiz or bug-hunt drill. |
| `GET` / `POST` | `/api/v1/learner/memory`, `/review` | `requireAuth` | Fetch learner accuracy/pitfalls/due reviews or submit SM-2 review score (`0..5`). |
| `GET` | `/api/v1/platforms/codeforces/problems`, `/contests` | Optional/Req | Live Codeforces Official API problem & upcoming contest feeds. |
| `POST` | `/api/v1/platforms/import` | Optional/Req | Import Codeforces problem or canonical LeetCode URL into `dsa_problems`. |
| `POST` | `/api/v1/ingestion/sync` | **`requireRole('admin')`** | Trigger or queue connector sync (`pdf`, `markdown`, `codeforces`, `url`, `github`). |
| `GET` | `/api/v1/ingestion/jobs` | Optional/Req | List ingestion jobs + active connectors. |

### Plans, Billing, Dashboard, Leaderboard, Company Prep & Admin
| Method | Endpoint | Auth | Purpose |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/plans` | Public | 3-tier catalog (`free`, `pro`, `elite`), limits, model tiers, billing mode & Razorpay sandbox URL. |
| `GET` | `/api/v1/billing/subscription` | `requireAuth` | Active subscription state (triggers lazy expiry sweep if ended), rate limit & quota summary. |
| `POST` | `/api/v1/billing/checkout` | `requireAuth` | Starts Demo / Razorpay Sandbox (`POST /v1/customers`, `/v1/orders`, `/v1/subscriptions`) or Stripe checkout. |
| `POST` | `/api/v1/billing/razorpay/verify` | `requireAuth` | Verifies order ownership (+ HMAC signature in live mode), captures payment or records simulated failure. |
| `POST` | `/api/v1/billing/cancel` | `requireAuth` | Schedules end-of-period cancellation (notifies Razorpay cancel API when applicable). |
| `GET` | `/api/v1/billing/history` | `requireAuth` | User's `billing_events` ledger history. |
| `POST` | `/api/v1/billing/webhook/stripe` | Raw HMAC | Stripe webhook receiver mounted before `express.json`. |
| `POST` | `/api/v1/billing/webhook/razorpay` | Raw HMAC | Razorpay webhook receiver (`x-razorpay-signature`) mounted before `express.json`. |
| `GET` | `/api/v1/dashboard` | `requireAuth` | Aggregated journey KPIs, 14-day XP sparkline, live quota bars, topic mastery, company readiness & top-5 preview. |
| `GET` | `/api/v1/leaderboard` | `requireAuth` | Privacy-safe global rankings (`window=all\|month\|week`, optional `company` filter gated to Pro+); hides emails & `admin`/`mentor` roles. |
| `PATCH` | `/api/v1/leaderboard/preferences` | `requireAuth` | Update display handle, target company & opt-out toggle (staff forced hidden server-side). |
| `GET` | `/api/v1/companies`, `/:slug` | `requireAuth` | List 8 company tracks or fetch filtered training questions, progress & linked cheat sheets. |
| `POST` | `/api/v1/companies/:slug/progress` | `requireAuth` | Update `todo \| in_progress \| solved` status and award idempotent XP (`25`/`50`/`90`). |
| `GET` | `/api/v1/cheat-sheets`, `/:slug`, `/:slug/download` | `requireAuth` | List/read cheat sheets or download `.md` (download gated to Pro+, company sheets to Elite+). |
| `POST` | `/api/v1/advisor`, `/advisor/stream` | `requireAuth` + quota | Company Preparation Guide LangGraph Agent (`guard -> loadCompany -> inspectLearner -> retrieveKnowledge -> buildPlan -> writeGuide`). |
| `GET` | `/api/v1/admin/overview`, `/users` | `requireRole('admin')` | Platform totals, plan split, separated live vs. sandbox revenue, searchable user list & expiry states. |
| `PATCH` | `/api/v1/admin/users/:id/role` | `requireRole('admin')` | Change RBAC role (`user \| mentor \| admin`); auto-hides staff from leaderboard & blocks self-demotion. |
| `PATCH` | `/api/v1/admin/users/:id/plan` | `requireRole('admin')` | Grant/override subscription tier (optional `expiresInSeconds` for trials) & immediately reset Redis rate limits. |
| `POST` | `/api/v1/admin/billing/expire-sweep` | `requireRole('admin')` | Run `expireEndedSubscriptions()` on demand to downgrade ended paid subscriptions to Free. |

---

## 12. Frontend Architecture (React 19 + Dual Themes & Responsive UI)

Built under [`src/`](src/App.jsx) using **React 19, Vite 6, Tailwind CSS v4, and Lucide Icons**, engineered with two distinct mode-specific palettes and verified across mobile (`375×812`), tablet (`768×1024`), laptop (`1280×800`), desktop (`1440×900`), and ultrawide (`1920×1080`) viewports:

- **Dark Mode — Aqua Splash (`html.dark`):** Background `#1C2223`, surface `#303A3B`, elevated `#252D2E`, Aqua `#80C9CB` primary controls/accents, polar aurora mist, snowfall stars, and Aqua 3D clay ornaments.
- **Light Mode — Pastel Christmas Editorial (`:root`):** Snowy canvas `#FAFBF9`, crisp card surface `#FFFFFF`, elevated `#F1F5F2`, Pastel Pine `#7DC49D` (`#25734E` link), Pastel Cranberry `#DF6B74` (`#9E343D` ink), Champagne Gold `#D9B15A`, soft mint/rose/gold auroras, and festive peppermint/pine 3D clay ornaments. Pre-paint hydration in [`index.html`](index.html) reads `dsa_theme` before React mounts to eliminate initial theme flicker.

| View / Component | File | Responsibilities & Responsive Behavior |
| :--- | :--- | :--- |
| **Root Router & Theme Shell** | [`src/App.jsx`](src/App.jsx), [`src/components/Header.jsx`](src/components/Header.jsx) | URL history routing (`/`, `/chat`, `/workspace`, `/prep`, `/leaderboard`, `/knowledge`, `/revision`, `/plans`, `/admin`, `/login`, `/signup`), scrollable card modal (`max-h-[90dvh]`), responsive header (`Home · Chat · Workspace · Prep · Ranks · Knowledge · Revise · Plans`, plus `Admin` for admins only), plan badge, and twinkling fairy-light garland. |
| **Interactive Journey Dashboard** | [`src/components/DashboardHome.jsx`](src/components/DashboardHome.jsx) | Logged-in `/` command center: clean plan pill, streak/XP/rank/solved KPI cards, 14-day XP activity sparkline, live quota bars, company readiness cards, topic mastery bars, top-5 Global Leaders preview, and quick launch tiles. |
| **Company Prep Hub & Advisor** | [`src/components/CompanyPrepHub.jsx`](src/components/CompanyPrepHub.jsx) | 8 company selector pills, round/difficulty-filtered training questions with progress toggles, Markdown cheat-sheet viewer & `.md` download, and the **Advisor Agent** tab with tailored roadmaps, weak-topic alerts, mock drills & tool trail. |
| **Global Leaderboard** | [`src/components/LeaderboardPage.jsx`](src/components/LeaderboardPage.jsx) | All-Time / Month / Week filters, Pro+ company-track filter, pinned user rank (`Hidden (Staff)` for admin/mentor), handle editor & opt-out toggle; emails and staff accounts never appear. |
| **Plans, Razorpay Sandbox & Upgrade UI** | [`src/components/PricingPlansPage.jsx`](src/components/PricingPlansPage.jsx), [`src/components/UpgradeModal.jsx`](src/components/UpgradeModal.jsx) | 3-tier comparison matrix, Monthly/Annual toggle, 3-card subscription status grid (`Current Plan`, `API Speed Limit`, `Renewal / Expiry`), interactive **Razorpay Virtual Sandbox** modal (*Simulate Pay / Simulate Fail*), billing history, and reusable contextual upgrade modal triggered on `403`/`413`/`429`. |
| **Admin Console** | [`src/components/AdminConsolePage.jsx`](src/components/AdminConsolePage.jsx) | Admin-only RBAC console: user counts, plan distribution, separated live vs. sandbox revenue, searchable user table with instant Role & Plan selectors, `Status`/`Rate Limit`/`Ends` columns, and **Run Expiry Sweep** button. |
| **Auth Pages** | [`src/components/AuthPage.jsx`](src/components/AuthPage.jsx) | Dedicated `/login` & `/signup` pages (`100dvh` centered layout, `max-w-[400px]` -> `sm:max-w-md`) with validation, password toggle, and JWT persistence in [`src/utils/apiClient.js`](src/utils/apiClient.js). |
| **Chat Studio & In-Chat MCP** | [`src/components/GeminiChatView.jsx`](src/components/GeminiChatView.jsx), [`src/components/MarkdownRenderer.jsx`](src/components/MarkdownRenderer.jsx) | Fixed overlay thread drawer (`w-72`) with backdrop on mobile (`< md`), persistent sidebar on `md+`, non-overlapping `shrink-0` top bar, `100dvh` viewport sizing, PNG/JPEG/WEBP attach & paste, Gemini-style **Tools** popover (7 MCP tools), SSE live node/token streaming, GFM tables, and LaTeX inline math. |
| **Problem-Solving Workspace** | [`src/components/ProblemSolverWorkspace.jsx`](src/components/ProblemSolverWorkspace.jsx), [`src/components/LivePlatformsModal.jsx`](src/components/LivePlatformsModal.jsx) | **Adaptive Live Platforms & Results IDE:** On mobile/tablet (`< 1024px`), **Live Platforms** collapses into a compact toolbar button + bottom-sheet modal drawer (`LivePlatformsModal`); on laptop/desktop (`1024px–1535px`) it docks right (`5` cols) beneath on-demand AI Results; on ultrawide (`>= 1536px`) an idle `8/4` split shifts dynamically into a **3-column IDE** (`5/4/3`) when Hints, Editorial Slice, Analysis, Validation, or Solve outputs appear. |
| **Problem Brief & Solve Path** | [`src/components/SolveBrief.jsx`](src/components/SolveBrief.jsx), [`src/utils/briefView.js`](src/utils/briefView.js) | Loads by itself when a problem opens: pattern with textbook page, **From your library** (notes, lessons, past solutions with Reuse), a *In your textbook / Not in your textbook* badge with a **Fill the gap** note box, **Watch out** (repeated mistakes and past attempts on related problems that went wrong, from Mistake Memory), solve path revealed one step at a time, starter templates, problem ladder, and the retrieval trail. A stage bar (**Brief, Solve, Coach, Learn**) shows where you are. |
| **Coach Report** | [`src/components/CoachReport.jsx`](src/components/CoachReport.jsx), [`src/utils/coachView.js`](src/utils/coachView.js) | **Coach me** button in the Workspace: live step list while the agent works, then the report (verdict badge, missing idea, source chips that open the passage, repeated-mistake notice, **From your mistake memory** with old and current code side by side, similar past solution, review date, next problem, tool trail) and **Save this lesson**. Stacks to one column on phones. |
| **My Revision Pack** | [`src/components/RevisionPack.jsx`](src/components/RevisionPack.jsx), [`src/components/PastMistakeCard.jsx`](src/components/PastMistakeCard.jsx) | `/revision` (nav: **Revise**): one card group per topic with *Recall your lesson*, *Spot the bug in your old code* and *Re-read the textbook* cards, answers hidden until asked, **I remembered / I forgot** (SM-2), and a print layout. |
| **Knowledge Studio** | [`src/components/KnowledgeExplorer.jsx`](src/components/KnowledgeExplorer.jsx), [`src/components/PinterestCard.jsx`](src/components/PinterestCard.jsx) | Responsive **My Study Notes (Private RAG)** (`2xl:grid-cols-4`), GitHub Repo sync, mobile-safe **Daily RAG Drill** MCQ/bug-hunt trainer (`SM-2`), and `1 / 2 / 3 / 4`-column DSA masonry cards. |
| **3D Clay Artifacts & Atmosphere** | [`src/components/BrandLogo.jsx`](src/components/BrandLogo.jsx), [`src/components/Holiday3DScene.jsx`](src/components/Holiday3DScene.jsx), [`src/components/SnowfallOverlay.jsx`](src/components/SnowfallOverlay.jsx) | Reactive Light/Dark brand logo + 14 custom pointer-parallax & left/right gliding 3D clay SVG figurines (`PageHolidayTrack`), aurora curtains, and bottom snowbank silhouette. |

- **Chat that survives page switches ([`src/utils/chatSession.js`](src/utils/chatSession.js)):** The current thread, messages, unsent draft, language and hint mode live in a store outside the Chat page. Opening the Workspace, Knowledge or Revise page and coming back keeps the conversation, and an answer that is still streaming keeps arriving while you are on another page. The finished parts are also saved in `localStorage` (one entry per user, newest 100 messages, no image previews), so a reload keeps them; if a reply was still running at reload time, the page fetches the saved thread from the server. Signing out clears the chat saved in the browser (the server still keeps the history in the threads sidebar).

---

## 13. Repository Directory Structure

```text
dsa-agent/
├── .env.example                     # Environment template (DB, Gemini keys, semantic cache, auth, sandbox)
├── .env.test.example                # Isolated offline test database & deterministic mock LLM template
├── .github/workflows/               # deploy.yml & terraform.yml (OIDC, Trivy, EKS, S3/CloudFront)
├── index.html                       # Vite entry with pre-paint dark/light theme script
├── Dockerfile                       # Multi-stage non-root Node 22 container
├── docker-compose.yml               # Local pgvector (PG16), Redis 7, migrate, api, worker
├── package.json                     # Project scripts & ESM dependencies
├── vite.config.js                   # Vite 6 bundler & /api /health dev proxy
├── DEPLOY.md                        # One-time AWS/EKS setup for the AWS pipeline
├── config/
│   ├── index.js                     # Zod-validated centralized configuration loader
│   └── plans.js                     # Single source of truth for Free/Pro/Elite tiers, quotas, model routing & rate limits
├── backend/
│   ├── server.js                    # Express API v1, Auth/RBAC, raw-body webhooks, expiry sweeper, SSE streaming, SPA fallback
│   ├── mcp-server.js                # Stdio MCP Server (16 Zod tools + resources + prompts)
│   └── middleware/                  # auth.js, entitlements.js, rateLimiter.js, sanitizer.js, securityHeaders.js, trace.js
├── core/
│   ├── indexer.js                   # Seed PDF CLI indexer
│   ├── cliQuery.js                  # Interactive terminal CLI
│   ├── multiAgentGraph.js           # 9-node LangGraph StateGraph (Vision, Dual-Compare, Parallel, Stream)
│   ├── coachGraph.js                # Coach agent: test -> diagnose -> recall -> ground -> remember -> report
│   ├── briefingGraph.js             # Problem Brief agent: guard -> recall -> plan -> report (retrieval before coding)
│   ├── companyAdvisorGraph.js       # Company Prep Advisor agent: guard -> loadCompany -> inspectLearner -> retrieveKnowledge -> buildPlan -> writeGuide
│   ├── grounding.js                 # Coverage gate: keeps textbook passages that name the problem's topic
│   ├── mistakeMemory.js             # Mistake Memory + Revision Pack rules (what counts as a mistake, cards)
│   ├── toolRegistry.js              # The 16 tools (schemas + run), shared by MCP server, app, Coach, Brief and Advisor
│   ├── pgCheckpointer.js            # Conversation ownership, turns & checkpoints in PostgreSQL
│   └── utils/                       # genaiClient.js (Gemini key vs Vertex AI client), logger.js, piiRedactor.js, safeFetch.js, boundedMap.js
├── db/
│   ├── pool.js                      # pg connection pool, transactions & health check
│   ├── migrate.js                   # Idempotent SQL migration runner
│   ├── vectorStore.js               # PostgresPgvectorStore (tenant SQL filters, HNSW+FTS+RRF)
│   └── migrations/                  # 001..011 SQL migrations
├── docs/
│   ├── ARCHITECTURE.md              # Design specification
│   └── dsa.pdf                      # Seed DSA textbook corpus (211 indexed chunks)
├── eval/
│   ├── goldenDataset.json           # Curated DSA evaluation benchmark queries
│   └── runEval.js                   # Retrieval metrics + RAG Triad evaluator (--triad / --judge / --sandbox)
├── execution/
│   ├── languages.js                 # Python, JavaScript, C++17, Java 21 adapters
│   ├── sandboxRunner.js             # Isolated ephemeral Docker runner (--network=none, R/O, non-root)
│   └── testSuites.js                # Deterministic test suites & constraint edge cases
├── ingestion/
│   ├── pipeline.js                  # Orchestrates extract -> redact -> chunk -> embed -> upsert
│   ├── worker.js                    # Background queue worker (SQS / PG SKIP LOCKED)
│   ├── chunkers/                    # structureChunker.js & codeChunker.js
│   ├── connectors/                  # pdf, markdown, codeforces, url, github connectors + registry
│   ├── embeddings/                  # GeminiEmbeddingProvider, LocalHash, KeyRotator + classifyKeyFailure (rotation by key limits)
│   └── queue/                       # PostgresLocalJobQueue & SqsJobQueueAdapter
├── prompts/
│   ├── guardrails.js                # Input jailbreak/SSRF/exploit & output privacy/citation/honesty guards
│   ├── contextBuilder.js            # Budgeted untrusted-block + learner-profile prompt assembly
│   ├── llmHarness.js                # Streaming + multimodal Gemini/fallback client & CircuitBreaker
│   ├── schemas.js                   # Zod schemas (Intent, QueryPlan, Solver, Code, Vision, Quiz, Editorial, Judge)
│   └── templates/index.js           # Versioned system prompt templates
├── services/
│   ├── authService.js               # scrypt hashing, HS256 JWT sign/verify, live plan/expiry hydration, revoked_tokens
│   ├── billingService.js            # Demo / Razorpay Sandbox (Beeceptor) / Razorpay live / Stripe adapters + expiry sweeper
│   ├── cacheService.js              # ioredis exact cache + pgvector/LRU Semantic Cache
│   ├── companyService.js            # Company tracks, filtered questions, progress tracking & Markdown cheat sheets
│   ├── dsaService.js                # Shared core service across REST, SSE, MCP & CLI (plan-tiered LLM + cache isolation)
│   ├── gamificationService.js       # Anti-farming XP ledger, streaks, Dashboard aggregator & RBAC-safe leaderboard
│   ├── learnerMemoryService.js      # SM-2 spaced repetition + DSA bug pattern tracker
│   ├── metricsService.js            # Counters & rolling latency snapshots
│   ├── platformService.js           # Live Codeforces API + canonical LeetCode URL importer
│   └── templateLibrary.js           # Multi-language DSA starter template matcher
├── src/
│   ├── App.jsx
│   ├── index.css                    # Aqua Splash Dark / Pastel Christmas Light variables + aurora & twinkle animations
│   ├── utils/apiClient.js           # authFetch, Bearer injection, billing/dashboard/leaderboard/company/admin APIs
│   └── components/                  # Header, BrandLogo, Holiday3DScene, SnowfallOverlay, AuthPage, DashboardHome, CompanyPrepHub, LeaderboardPage, PricingPlansPage, AdminConsolePage, UpgradeModal, GeminiChatView, MarkdownRenderer, ProblemSolverWorkspace, CoachReport, LivePlatformsModal, KnowledgeExplorer, PinterestCard, ErrorBoundary
├── k8s/                             # Kubernetes manifests (deployment, worker, service, hpa, network-policy)
├── terraform/                       # AWS VPC, EKS, ECR, S3, CloudFront/ALB, WAF, ElastiCache, SQS, RDS, Secrets, OIDC
├── terraform-gcp/                   # GCP (live): Cloud Run service + jobs, Cloud SQL, Secret Manager, Artifact Registry; README-GCP.md
└── tests/                           # unit, adversarial, integration, e2e, sandbox (npm test: 363 unit + adversarial)
```

---

## 14. Local Development Setup & Commands

1. **Install & Configure Environment:**
   ```bash
   npm install
   cp .env.example .env
   # GEMINI_API_KEY=key1,key2,key3,key4  -> rotated by each key's limits (section 7.4)
   # or GOOGLE_GENAI_USE_VERTEXAI=true + GOOGLE_CLOUD_PROJECT=<project> (after: gcloud auth application-default login)
   # Set a strong JWT_SECRET. .env is git-ignored: never commit keys.
   ```
2. **Start Local PostgreSQL (`pgvector`) & Redis (Docker):**
   ```bash
   docker compose up -d postgres redis
   npm run migrate   # Runs 001..007 migrations cleanly
   npm run index     # Indexes docs/dsa.pdf (211 chunks) into pgvector (add -- --full to re-embed after changing the embedding model)
   ```
3. **Run Servers for Development:**
   ```bash
   npm run server    # Express API on http://localhost:3001
   npm run dev       # Vite SPA on http://localhost:3000 (proxies /api & /health -> :3001)
   npm run worker    # Optional background ingestion queue worker
   ```

**NPM Scripts Reference:**
- `npm run build` — Production Vite bundle into `dist/` (each page is a separate chunk loaded on first use; React in its own cacheable chunk)
- `npm run lint` — `node --check` syntax check of every backend JS module (not a full linter; `.jsx` is checked by the build)
- `npm run eval` — Runs retrieval metrics; run `node eval/runEval.js --offline --triad` (or `--live`) for full RAG Triad reporting
- `npm run mcp` — Launches the standalone stdio MCP server
- `npm test` — unit + adversarial tests (no database needed)
- `npm run test:integration` / `npm run test:e2e` — need the isolated test database: copy `.env.test.example` to `.env.test` and follow the 3 setup steps at its top. Tests refuse any database whose name does not end in `_test` and use Redis DB 15. Integration files run one at a time.
- `npm run test:sandbox` — real Docker sandbox tests (needs Docker; pulls the language images once)

---

## 15. Cloud Deployment: GCP (live) & AWS

Two Terraform setups. **GCP is the one running now**; the AWS one is complete but not deployed.

| | GCP ([`terraform-gcp/`](terraform-gcp/)) | AWS ([`terraform/`](terraform/), [`k8s/`](k8s/)) |
| :--- | :--- | :--- |
| Status | **Live** at https://dsa-agent-api-113562356909.asia-south1.run.app | Not deployed |
| App | Cloud Run (API serves the SPA too, one origin) | EKS pods behind ALB; SPA on S3 + CloudFront |
| Database | Cloud SQL Postgres 16 + pgvector | RDS Postgres 16 + pgvector |
| Secrets | Secret Manager | Secrets Manager + External Secrets |
| Redis / queue worker / WAF | Not deployed (memory rate limits; syncs run inline) | ElastiCache, SQS worker, WAFv2 |
| Deploy | Manual: `docker buildx` + `terraform apply` | GitHub Actions on push to `main` |
| Rough cost at low traffic | ~$10–20 / month | ~$250–350 / month |

### 15.1 GCP: Cloud Run + Cloud SQL (live)

Project `concise-forge-517712-n9`, region `asia-south1` (Mumbai). Terraform state in
`gs://dsa-agent-tfstate-concise-forge-517712-n9`. Full runbook: [`terraform-gcp/README-GCP.md`](terraform-gcp/README-GCP.md).

```mermaid
flowchart LR
    Browser["Browser"] --> Run["Cloud Run: dsa-agent-api\n(API + React SPA, 0-3 instances)"]
    Run -->|Cloud SQL connector socket| SQL[("Cloud SQL dsa-agent-pg\nPostgres 16 + pgvector, db-f1-micro")]
    Run --> SM["Secret Manager\nDB password, JWT secret, Gemini keys"]
    Run --> Gemini["Gemini API\n(4 keys, rotated)"]
    Jobs["Cloud Run jobs\ndsa-agent-migrate, dsa-agent-index"] --> SQL
    AR["Artifact Registry\ndsa-agent/app:GIT_SHA"] -.image.-> Run
    AR -.image.-> Jobs
```

| Resource | Details |
| :--- | :--- |
| Cloud Run service `dsa-agent-api` | Scales 0–3, 1 vCPU / 1 GiB, public (`invoker_iam_disabled`), runs as service account `dsa-agent-run` |
| Cloud SQL `dsa-agent-pg` | Postgres 16, pgvector 0.8.x, `db-f1-micro`, public IP with **no** authorized networks (reachable only through the IAM-checked Cloud SQL connector), daily backups |
| Secret Manager | `dsa-agent-db-password`, `dsa-agent-jwt-secret` (both generated by Terraform), `dsa-agent-gemini-api-key` (from your `.env`) |
| Cloud Run jobs | `dsa-agent-migrate` (`node db/migrate.js`), `dsa-agent-index` (`node core/indexer.js`) |
| Not deployed | Redis, the ingestion worker, the code sandbox (`SANDBOX_MODE=disabled`, as on AWS) |

**First deploy**

```bash
# 1. State bucket (once)
gcloud storage buckets create gs://<state-bucket> --location=asia-south1 --uniform-bucket-level-access
cd terraform-gcp && export GOOGLE_OAUTH_ACCESS_TOKEN=$(gcloud auth print-access-token) && terraform init

# 2. Registry first, then build the image for linux/amd64 and push it
terraform apply -var image=placeholder -target=google_artifact_registry_repository.app
IMG=asia-south1-docker.pkg.dev/<project>/dsa-agent/app:$(git rev-parse --short HEAD)
gcloud auth print-access-token | docker login -u oauth2accesstoken --password-stdin https://asia-south1-docker.pkg.dev
docker buildx build --platform linux/amd64 -t $IMG --push ..

# 3. Everything else (keys come from .env, never from a committed file)
export TF_VAR_gemini_api_key="$(grep '^GEMINI_API_KEY=' ../.env | cut -d= -f2-)"
terraform apply -var image=$IMG

# 4. Schema and textbook
gcloud run jobs execute dsa-agent-migrate --region asia-south1 --wait
gcloud run jobs execute dsa-agent-index --region asia-south1 --args=--full --wait
```

**Redeploy a new version:** build and push a new `IMG` tag (step 2), then step 3; run the migrate job when there
are new migrations. Always export `TF_VAR_gemini_api_key` before `terraform apply`, or Terraform removes the stored keys.

**Terraform variables** ([`terraform-gcp/variables.tf`](terraform-gcp/variables.tf)): `image` (required),
`project_id`, `region`, `db_tier`, `max_instances`, `gemini_api_key` (sensitive), `use_vertex_ai` (default `false`),
`llm_model` (`gemini-2.5-flash`), `llm_fallback_model` (`gemini-3-flash-preview`), `llm_max_retries` (`4`),
`embedding_model` (`gemini-embedding-001`), `vertex_location`, `vertex_embedding_location`.

**Vertex AI instead of keys:** `terraform apply -var image=$IMG -var use_vertex_ai=true -var embedding_model=text-embedding-005 -var llm_model=gemini-3-flash-preview`
gives the service account `roles/aiplatform.user` and uses no key. On this project Vertex refuses text generation
until the billing account is upgraded to a full paid account (embeddings work).

**Tear down:** `terraform destroy -var image=$IMG` (Cloud SQL has deletion protection off, so this deletes the database).

### 15.2 AWS: EKS + RDS + CloudFront (Terraform + CI/CD)

- **Terraform Modules ([`terraform/`](terraform/main.tf)):** Provisions `vpc`, `ecr`, `eks`, `s3`, `waf`, `cloudfront_alb` (routes `/*` -> S3 static bundle and `/api/*` -> ALB/EKS with zero CORS drift), `elasticache` (Redis), `sqs`, `signer` + KMS (provisioned, but CI does not sign images yet), `secrets`, `iam_oidc` (keyless GitHub Actions auth), and `rds_postgres` (PostgreSQL 16 `pgvector`).
- **Kubernetes ([`k8s/`](k8s/)):** Separate API & worker deployments, HPA autoscaling, service definitions, and restrictive network policies.
- **GitHub Actions ([`.github/workflows/`](.github/workflows/)):** Runs quality gates + evaluation checks, builds container images, scans with Trivy, pushes via OIDC to ECR, deploys to EKS, and invalidates CloudFront. One-time AWS/cluster setup (secrets, load balancer controller, deploy permissions, GitHub variables) is in [`DEPLOY.md`](DEPLOY.md).
- **Before deploying:** [`terraform/backend.tf`](terraform/backend.tf) points at a state bucket in the original author's AWS account; create your own bucket and lock table and change it. The AWS account must allow EKS, RDS, IAM, DynamoDB and the other services (an organization SCP that denies them stops the deploy).

---

## 16. RAG Triad Evaluation & Automated Test Results

### 16.1 Retrieval & RAG Triad Benchmark (`eval/runEval.js --offline --triad`)
Evaluated across [`eval/goldenDataset.json`](eval/goldenDataset.json) (`6` curated benchmark queries):

| Mode | Recall@5 | Precision@5 | MRR | nDCG@5 |
| :--- | :---: | :---: | :---: | :---: |
| **Dense (`Cosine`)** | `1.0000` | `0.4333` | `1.0000` | `0.9755` |
| **Lexical (`Overlap`)** | `1.0000` | `0.5333` | `1.0000` | `0.9722` |
| **Hybrid (`RRF k=60 + Rerank`)** | `1.0000` | `0.5333` | `1.0000` | `0.9637` |

- **Triad Averages (`judgeMode: deterministic-only`, `sandboxMode: disabled`):**
  - **Context Relevance:** `0.8133`
  - **Grounded Faithfulness:** `1.0000`
  - **Sandbox Pass Rate:** `null` (honestly omitted until `SANDBOX_MODE=docker` + `--sandbox` is enabled; pass `--judge` with a live Gemini key to blend LLM-as-a-Judge scores).

### 16.2 Test & Build Results

Latest run (2026-12-19), after 3-tier subscriptions, Razorpay Sandbox, DB-driven expiry & rate limits, Company Prep Advisor, Dashboard, Leaderboard RBAC, and PostgreSQL-only vector store cleanup:

| Check | Result |
| :--- | :--- |
| `npm test` (unit + adversarial) | 363/363 passed (`101` suites, `0` failed, `0` skipped) |
| `npm run lint` / `npm run build` | passed (`115` JS modules) / built (`1623` modules) |
| `npm run migrate` (local PG16 + `pgvector 0.8.6`) | `11/11` applied (`companies=8`, `company_questions=47`, `cheat_sheets=10`, `dsa_problems=20`) |
| Live Razorpay Sandbox & expiry lifecycle | `POST /v1/customers`, `/v1/orders`, `/v1/subscriptions` returned `200 OK`; `FREE (120/min) -> PRO (300/min) -> expired -> FREE (120/min, status=expired, event=plan_expired)` verified live |
| Live staff RBAC check | `admin`/`mentor` rows excluded from public leaderboard SQL & UI; non-admin `/api/v1/admin/*` returns `403` |

Earlier GCP run (2026-12-16), after the GCP deploy, key rotation, Vertex AI and stream-recovery changes:

| Check | Result |
| :--- | :--- |
| `npm test` (unit + adversarial) | 347/347 passed |
| `npm run lint` / `npm run build` | passed / built |
| Live GCP check | `/health/ready` ready (pgvector 0.8.7); register/login, problem list, textbook search; streamed chat with real Gemini answers on rotated keys; broken streams (503 mid-answer) recovered to full answers; chat kept across Workspace switch, reload, and cleared on sign-out |
| Live key check | all 4 keys answer on `gemini-2.5-flash` and `gemini-3-flash-preview`; `gemini-embedding-001` works; calls rotate #1 -> #2 -> #3 -> #4 |
| `terraform validate` (`terraform-gcp/`) | passed |

Earlier full run (2026-12-14; integration, e2e and sandbox suites were not re-run on 2026-12-16):

| Check | Result |
| :--- | :--- |
| `npm test` (unit + adversarial, 2026-12-19) | 379/379 passed (`0` failed, `8.25s`) |
| `npm run lint` / `npm run build` (2026-12-19) | passed (`126` JS modules) / built (`1623` modules, `6.51s`) |
| Live local system-design verification (2026-12-19) | Passed: JWKS, `/metrics` 401/403/200 Prometheus, `SameSite=Strict` refresh rotation + `TOKEN_REUSE_DETECTED`, feature-flag `503` kill switch, FinOps, audit chain verify + immutable trigger, 6-table non-superuser RLS isolation, partial HNSW split + visibility sync trigger, Streamable HTTP MCP scoped tokens (`initialize`/`tools/list`/`tools/call`/`403`/revoke/`401`), B2B mentor cohort isolation, billing reconcile, live `refundQuota`, `runExpirySweep.js`, `archiveOldLedgers.js` dry-run + concurrent MV refresh |
| `npm run test:integration` (earlier 2026-12-14, isolated `dsa_intelligence_test` DB, Redis DB 15) | 40/40 passed |
| `npm run test:e2e` (earlier 2026-12-14) | 1/1 passed |
| `npm audit --omit=dev --audit-level=critical` (CI gate) | passes (0 critical; 5 high, 7 moderate remaining in `@langchain/core`, `@langchain/langgraph`, `langsmith`, `zod`, `qs`, `semver`, `uuid`) |
| `terraform fmt -check` / `validate` (`hashicorp/aws v5.100.0`) | passed |
| Browser check (headless Chromium, 320–1280 px, dark and light) | no console errors, no sideways scrolling, every form field named, visible keyboard focus |

| Coach, run for real (headless Chromium + real stdio MCP client, test database, Docker sandbox on, no AI key) | report shown at 375 and 1280 px, no console errors; `coach_my_attempt` returns the same report |

Not covered by these runs: anything on real AWS (the AWS setup has not been deployed).

The offline retrieval scores in 16.1 come from a small corpus written to match the golden questions, so treat them as a smoke test, not a quality measure.

---

## 17. Environment Configuration Reference

| Variable | Default | Purpose |
| :--- | :--- | :--- |
| `PORT` / `LOG_LEVEL` | `3001` / `info` | Express HTTP port and Winston log level |
| `DATABASE_URL` / `DATABASE_READ_URL` | `postgresql://postgres:postgres@localhost:5432/dsa_intelligence` / `""` | Primary PostgreSQL 16 + `pgvector` URI and optional read-replica URI for `queryRead()` |
| `SANDBOX_MODE` / `SANDBOX_REMOTE_URL` / `SANDBOX_REMOTE_TOKEN` | `disabled` / `""` / `""` | `disabled`, local ephemeral `docker`, or HTTPS `remote` Firecracker/gVisor execution service |
| `JWT_ALGORITHM` / `JWT_PRIVATE_KEY` / `JWT_PUBLIC_KEY` / `JWT_KEY_ID` | `HS256` / `""` / `""` / `dsa-key-1` | Default `HS256`; set `RS256` + PEM pair to enable `/.well-known/jwks.json` |
| `REFRESH_TOKEN_EXPIRES_IN_SECONDS` / `METRICS_TOKEN` / `WORKER_RUNS_SWEEPER` / `API_RUNS_SWEEPER` / `ADMIN_STEP_UP_SECONDS` | `1209600` / `""` / `false` / `true` / `0` | Rotating `SameSite=Strict` refresh TTL (14d), Prometheus `/metrics` bearer token, worker/API sweeper toggles, optional admin step-up recency window |
| `VECTOR_STORE_BACKEND` | `pgvector` | Vector backend (only `pgvector` is supported) |
| `GEMINI_API_KEY` | `""` | Comma-separated Gemini API keys, rotated by each key's limits (section 7.4) |
| `GEMINI_MODEL` / `GEMINI_PRO_MODEL` / `GEMINI_ELITE_MODEL` / `GEMINI_FALLBACK_MODEL` | `gemini-2.5-flash` / `gemini-2.5-flash` / `gemini-2.5-pro` / `gemini-3-flash-preview` | Per-tier primary and fallback Gemini models routed via `LLMHarness.forTier()` |
| `RATE_LIMIT_WINDOW_MS` / `RATE_LIMIT_MAX_REQUESTS` | `60000` / `300` | Window & fallback max (authenticated users use `config/plans.js`: Free `120/min`, Pro `300/min`, Elite/Staff `600/min`; auth routes stay `25/min` per IP) |
| `BILLING_MODE` / `APP_BASE_URL` | `demo` (`razorpay_sandbox` in `.env.example`) / `http://127.0.0.1:3000` | Payment mode (`demo \| razorpay_sandbox \| razorpay \| stripe`) and checkout return URL |
| `RAZORPAY_API_BASE` / `RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET` / `RAZORPAY_WEBHOOK_SECRET` | `https://razorpay-mock-api.mock.beeceptor.com` / unset | Allowlisted HTTPS Razorpay endpoint (Beeceptor sandbox or `https://api.razorpay.com`), key credentials & webhook HMAC secret |
| `STRIPE_SECRET_KEY` / `STRIPE_WEBHOOK_SECRET` / `STRIPE_PRICE_*` | unset | Optional live Stripe Checkout & raw-body webhook HMAC adapter |
| `LLM_MAX_RETRIES` | `3` (`4` in `.env.example`) | Attempts per model call; set it to at least the number of keys |
| `GEMINI_API_VERSION` | `v1beta` | Gemini API version for key calls (`v1` does not serve preview models) |
| `LLM_THINKING_LEVEL` | `LOW` | Gemini 3 thinking level (`MINIMAL`/`LOW`/`MEDIUM`/`HIGH`, empty = model default) |
| `GOOGLE_GENAI_USE_VERTEXAI` / `GOOGLE_CLOUD_PROJECT` | `false` / unset | Use Vertex AI with the runtime's Google identity instead of keys (project required) |
| `GOOGLE_CLOUD_LOCATION` / `VERTEX_EMBEDDING_LOCATION` | `global` / same as `GOOGLE_CLOUD_LOCATION` | Vertex location for generation, and for embeddings if different |
| `EMBEDDING_PROVIDER` | `gemini` | `gemini` (keys or Vertex) or `local-hash` (offline, no AI) |
| `GEMINI_EMBEDDING_MODEL` / `EMBEDDING_DIMENSION` | `gemini-embedding-001` / `768` | Embedding model & enforced vector dimension (`text-embedding-005` on Vertex) |
| `RETRIEVAL_DENSE_TOP_K` / `LEXICAL_TOP_K` / `FINAL_TOP_K` | `12` / `12` / `6` | Hybrid search candidate & context budgets (`RRF k=60`) |
| `SEMANTIC_CACHE_THRESHOLD` / `SEMANTIC_CACHE_TTL_SECONDS` | `0.94` / `600` | Cosine match threshold and semantic cache TTL |
| `SANDBOX_MODE` / `SANDBOX_TIMEOUT_MS` | `disabled` / `5000` | Set `docker` for isolated container execution |
| `CORS_ORIGINS` | `""` | Comma-separated browser origins allowed to call the API (required in production: the CloudFront URL on AWS, the Cloud Run URL on GCP) |
| `TRUST_PROXY` | `0` | Proxies in front of the app (`1` on Cloud Run, `2` behind CloudFront + ALB), so rate limits count per user |
| `DB_HOST` / `DB_PORT` / `DB_NAME` / `DB_USER` / `DB_PASSWORD_FILE` / `DB_SSL` | unset | Alternative to `DATABASE_URL` (used on Kubernetes): the password is read from a mounted file, so a rotated password is picked up without a restart |
| `LLM_TIMEOUT_MS` / `LANGGRAPH_RECURSION_LIMIT` | `18000` / `15` | Time limit for one model call and step limit for one graph run |
| `MCP_USER_ID` | unset | User the stdio MCP server acts as for the personal tools; unset means they refuse |
| `REDIS_URL` / `SQS_QUEUE_URL` | `""` | Optional Redis cache/rate-limiter and AWS SQS queue |
| `AUTH_MODE` / `JWT_SECRET` / `REQUEST_BODY_LIMIT` | `required` / insecure dev value (the app refuses to start in production without a strong secret) / `4mb` | Auth enforcement mode, JWT signing secret (fail-closed in `NODE_ENV=production`), body size cap |

---

## 18. Operational Troubleshooting

| Symptom | Cause & Fix |
| :--- | :--- |
| `/health/ready` returns `503 degraded` | PostgreSQL container is offline or migrations are missing. Run `docker compose up -d postgres redis` and `npm run migrate`. |
| RAG queries return `0` shared chunks | Seed PDF hasn't been indexed yet. Run `npm run index`. |
| Codeforces API fails offline | Outbound network required for `https://codeforces.com/api`; catalog problems remain available locally. |
| Sandbox returns `executionStatus: 'disabled'` | Default safe policy. Set `SANDBOX_MODE=docker` on a Docker-enabled host to enable ephemeral container execution. |
| Chat answer appears, then turns into just the source list | Fixed (section 8.4): the stream broke part-way (Gemini `503` high demand) and the rule-based answer replaced it. Now the server asks again and returns the full answer. If you still see *"stopped part-way"*, Gemini was busy on every retry; ask again. |
| Answers are slow (15–40 s) or logs show `503 ... high demand` | `gemini-2.5-flash` is overloaded; each attempt moves to the next key and alternates to `gemini-3-flash-preview`. Making `GEMINI_MODEL=gemini-3-flash-preview` the primary (`-var llm_model=...` on GCP) avoids most of it. |
| AI answers are only headings and sources, logs show `api_key_cooldown` on every key | All keys are rate-limited or out of daily quota. They come back on their own (per-minute: seconds; daily: within the hour); add keys to `GEMINI_API_KEY` for more headroom. |

---

## 19. 3-Tier Subscriptions, RBAC, Razorpay Sandbox, Company Prep Advisor & Leaderboard

### 19.1 Tier Matrix (`config/plans.js`)
| Feature / Limit | **Free** (`$0`) | **Pro** (`$12/mo` · `$115/yr`) | **Elite** (`$29/mo` · `$278/yr`) |
| :--- | :--- | :--- | :--- |
| **API Rate Limit** | `120` req/min | `300` req/min | `600` req/min |
| **AI Chats / Day** | `15` (`1,500` chars) | `150` (`8,000` chars) | `1,000` (`24,000` chars) |
| **Vision Images / Day** | `2` (max `1 MB`) | `25` (max `3 MB`) | `100` (max `4 MB`) |
| **AI Model Tier** | `gemini-2.5-flash` (`MINIMAL`, `900` out) | `gemini-2.5-flash` (`LOW`, `2,200` out) | `gemini-2.5-pro` (`MEDIUM`, `4,500` out) |
| **Coach / Brief / Sandbox / Day** | `2` / `5` / `10` | `25` / `50` / `100` | `100` / `200` / `300` |
| **Private Notes / GitHub Syncs** | `3` notes / locked | `30` notes / `5` per week | `200` notes / `25` per week |
| **Company Tracks & Cheat Sheets** | 2 preview companies (2 Qs each), 2 sheets | 4 companies, downloadable pattern sheets | All 8 companies + company cheat sheets |
| **Prep Advisor Agent** | `1`/day (preview summary) | `10`/day (7-day personalized plan) | `50`/day (30-day roadmap + mock drills) |
| **Analytics & Leaderboard** | Basic streak/due + Top 50 view | Full mastery + company track filter | Full mastery + verified `elite` badge |

### 19.2 Subscription State Lifecycle & Rate-Limit Sync
- **Statuses:** `active`, `trialing`, `past_due`, `canceled`, `expired`.
- **Automatic downgrade to Free:** When `current_period_end <= NOW()`, `resolveEffectivePlan()` immediately returns `'free'` and `billingService.expireEndedSubscriptions()` transitions the DB row to `plan_tier = 'free'`, `status = 'expired'`, logs `plan_expired` in `billing_events`, and resets Redis `rl:dsa:user:<id>` so base limits (`120/min`) apply on the very next call. Runs lazily on read, every 5 minutes in background, and on demand via `POST /api/v1/admin/billing/expire-sweep`.
- **Instant upgrade sync:** Purchasing, upgrading, downgrading, or admin-granting a plan clears the user's Redis rate-limit bucket immediately via `resetRateLimitForUser()`.

### 19.3 Razorpay Virtual Sandbox Flow (`BILLING_MODE=razorpay_sandbox`)
- Targets the allowlisted HTTPS endpoint `https://razorpay-mock-api.mock.beeceptor.com` (official `https://api.razorpay.com` allowed for live keys; arbitrary URLs rejected to prevent SSRF).
- `POST /api/v1/billing/checkout` calls `/v1/customers`, `/v1/orders`, and `/v1/subscriptions` using Beeceptor's exact OpenAPI schema (`notes.notes_key_1/2`, string `fail_existing: "0"`, `start_at`/`expire_by`/`addons`/`offer_id`), storing a pending `order_created` record bound to `req.user.id`.
- The UI opens the **Razorpay Sandbox Checkout Modal** clearly marked *no real money is charged* with **Simulate Pay** and **Simulate Fail** buttons hitting `POST /api/v1/billing/razorpay/verify`.
- Live Razorpay (`BILLING_MODE=razorpay`) enforces HMAC-SHA256 payment signatures (`orderId|paymentId`), and both Stripe & Razorpay webhooks verify raw-body HMAC signatures before `express.json`.

### 19.4 RBAC & Leaderboard Privacy
- Roles: `user` (default on public sign-up), `mentor` (elite study entitlements), `admin` (full access, bypasses quotas, `/admin` console, cannot demote self).
- **Staff exclusion:** All leaderboard SQL queries filter `AND u.role = 'user'`; `admin`/`mentor` accounts are forced `show_on_leaderboard = FALSE` at rest, cannot opt back in via API, and never shift student ranks. Emails are never returned in leaderboard responses.
- **Anti-farming XP:** `user_xp_events` enforces unique `event_key` per solve/coach/advisor/quiz action inside a single transaction while updating `streak_days` and `longest_streak`.
| Logs show `Access requires an eligible paid billing account` | Vertex AI mode on a billing account that is not fully paid. Upgrade the billing account, or use Gemini API keys (`use_vertex_ai = false`). |
| Logs show `models/gemini-... is not found for API version v1` | Preview model called on `v1`. Keep `GEMINI_API_VERSION=v1beta`. `gemini-2.0-flash` is retired: do not use it as a fallback. |
| GCP: `terraform apply` wants to delete `dsa-agent-gemini-api-key` | `TF_VAR_gemini_api_key` was not exported. Export it from `.env` and plan again. |
| GCP: site returns CORS errors | Use the `https://dsa-agent-api-<project-number>.asia-south1.run.app` URL; it is the one in `CORS_ORIGINS`. |
| Node test runner hangs after suite finishes | It should not: every suite closes its database pool and Redis client. A hang means a test left a connection open, so fix the teardown rather than adding `--test-force-exit`. |

---

## 20. Production System Design, Scaling, Governance & SRE Controls

### Live-Implemented & Verified Locally
- **Read/Write Pool Separation & Pool Telemetry:** `db/pool.js` exposes `queryRead()` (wired into `gamificationService.getLeaderboard()`, `db/vectorStore.js` `denseSearch`/`lexicalSearch`, and `orgService`), `getPoolStats()`, and `withTenantTransaction(userId, role, fn)` (`SET LOCAL app.enforce_rls = 'on'`). RLS policies cover **6 tables**: `documents`, `chunks`, `conversations`, `conversation_turns`, `user_company_progress`, and `learner_topic_memory`. *Note:* local Docker connects as superuser `postgres` (`rolsuper=true, rolbypassrls=true`), which bypasses PostgreSQL RLS; all policies were verified using a non-superuser `NOBYPASSRLS` role where User B saw `0` rows of User A's private data. Production deployments must connect with a least-privilege non-superuser app role to enforce RLS engine-side.
- **Shared vs. Private HNSW Partitions & Leaderboard MV (`013`):** `chunks.visibility` syncs via trigger from `documents`, backed by separate partial HNSW indexes (`idx_chunks_embedding_shared_hnsw`, `idx_chunks_embedding_private_hnsw`). `mv_leaderboard_rankings` supports lock-free `REFRESH MATERIALIZED VIEW CONCURRENTLY` via `scripts/archiveOldLedgers.js` and worker outbox handlers.
- **Cross-Replica Resilience (`services/cacheService.js`, `prompts/llmHarness.js`):** Redis `SET NX PX` + Lua compare-and-delete leader locks (`expiry_sweep_job`), `dsa:bus:invalidate` Pub/Sub invalidation (auth identity cache, feature flags, plan rate-limit resets), shared API key cooldown hashes (`dsa:cooldowns:<pool>` pulled via `applyRemoteCooldowns()`), and Redis-synced `CircuitBreaker` state (`dsa:cb:gemini_llm`).
- **Auth Hardening, Step-Up & Zero-Trust Sessions (`services/authService.js`, `backend/server.js`):** Rotating opaque `dsa_refresh` `HttpOnly; SameSite=Strict` cookies (`POST /api/v1/auth/refresh`) with full `family_id` revocation on reuse (`401 TOKEN_REUSE_DETECTED`), optional `RS256` signing + `GET /.well-known/jwks.json`, optional `ADMIN_STEP_UP_SECONDS` recent-login guard on admin role/plan mutations, and 30s Redis identity/plan cache invalidated on plan/role/logout mutations.
- **Streamable HTTP Remote MCP (`services/mcpTokenService.js`):** JSON-RPC 2.0 `POST /api/v1/mcp/http` (`initialize`, `tools/list`, `tools/call`) authenticated by SHA-256 hashed scoped tokens (`mcp:read`, `mcp:coach`, `mcp:private_notes`) managed at `/api/v1/mcp/tokens`, decoupled from browser sessions.
- **B2B Multi-Org Cohorts (`services/orgService.js`):** `/api/v1/orgs`, `/api/v1/orgs/:orgId/members`, and `/api/v1/orgs/:orgId/summary` enforce strict org-scoped ABAC so mentors see only anonymized mastery/topic aggregates for assigned students (zero emails, zero billing, zero cross-org access).
- **Transactional Outbox, Billing Reconciliation & DLQ Replay:** `gamificationService.awardXp()` writes `xp_awarded` and `billingService` writes `plan_changed` into `outbox_events` consumed by `ingestion/worker.js` handlers; `POST /api/v1/admin/billing/reconcile` detects Stripe/Razorpay status drift; `POST /api/v1/admin/webhook-dlq/:id/replay` replays failed webhooks.
- **Automatic Quota Refunds & FinOps (`backend/middleware/entitlements.js`, `prompts/llmHarness.js`):** `refundQuota()` returns consumed credits on upstream `5xx` errors; `ai_usage_ledger` records `user_id`, `plan_tier`, `trace_id`, `node_name`, `cached_tokens`, and exact integer micro-USD cost.
- **Observability, Kill Switches & Resumable SSE:** Protected Prometheus `GET /metrics` (`0.0.4`), SHA-256 hash-chained `admin_audit_trail` with immutable trigger, 6 runtime feature flags + `maintenance_mode`, and Redis Streams SSE buffering with live `id:` frame headers + `GET /api/v1/streams/:runId?lastEventId=...`.
- **Admin SRE Console (`src/components/AdminConsolePage.jsx`):** Live controls for Feature Flags, 30d FinOps table, Audit Chain verify, Reconcile Billing, Outbox processing, and Webhook DLQ replay.

### Production Infrastructure Blueprints (Not Deployed to Cloud)
- [`execution/remoteSandboxClient.js`](execution/remoteSandboxClient.js) + [`execution/sandboxServer.js`](execution/sandboxServer.js) — standalone HTTP execution-plane client & server (`POST /v1/execute`, `GET /healthz`, timing-safe bearer auth, zero DB imports) ready to host behind Firecracker/gVisor/Kata.
- [`scripts/runExpirySweep.js`](scripts/runExpirySweep.js) + [`k8s/expiry-cronjob.yaml`](k8s/expiry-cronjob.yaml) — singleton leader-locked `CronJob` running every 5 minutes (pair with `API_RUNS_SWEEPER=false`).
- [`scripts/archiveOldLedgers.js`](scripts/archiveOldLedgers.js) — safe `--dry-run` retention/archival helper for append-only ledgers + concurrent materialized view refresh (pair with `pg_partman` monthly partitions + S3/GCS Parquet exports at multi-million-row scale).
- [`k8s/pgbouncer-deployment.yaml`](k8s/pgbouncer-deployment.yaml) — transaction-mode PgBouncer blueprint for connection pooling at replica scale.
- CI offline golden-set eval gate (`npm run eval -- --offline`) already runs blocking in [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml).

---

## License

ISC License — built by [kshitijx07](https://github.com/kshitijx07/dsa-agent).
