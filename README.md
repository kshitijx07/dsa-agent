# 🤖 DSA Multi-Agent LangGraph Swarm & MCP Cloud Infrastructure

[![AWS EKS](https://img.shields.io/badge/AWS-EKS_t3.micro-orange?logo=amazon-aws)](https://aws.amazon.com/eks/)
[![CloudFront](https://img.shields.io/badge/CDN-AWS_CloudFront-blue?logo=amazon-aws)](https://d391yr0wq8hp0p.cloudfront.net)
[![LangGraph](https://img.shields.io/badge/Orchestrator-LangGraph_Swarm-purple)](https://github.com/langchain-ai/langgraph)
[![Gemini 2.5 Flash](https://img.shields.io/badge/LLM-Gemini_2.5_Flash-4285F4?logo=google)](https://ai.google.dev/)
[![Pinecone](https://img.shields.io/badge/Vector_DB-Pinecone_768dim-00F0FF?logo=pinecone)](https://www.pinecone.io/)
[![Terraform](https://img.shields.io/badge/IaC-Terraform_Modules-7B42BC?logo=terraform)](https://www.terraform.io/)

A production-grade **Multi-Agent RAG Swarm & Model Context Protocol (MCP) Infrastructure** deployed on **Amazon EKS (Elastic Kubernetes Service)** behind an **AWS Application Load Balancer (ALB)** and **CloudFront Content Delivery Network (CDN)**.

Live Web Application: **[https://d391yr0wq8hp0p.cloudfront.net](https://d391yr0wq8hp0p.cloudfront.net)**

---

## 🏛️ Exact Production System Architecture

```mermaid
flowchart TD
    subgraph ClientLayer ["🌐 Client & Edge Network"]
        User["User Browser"]
        CF["AWS CloudFront CDN\n(d391yr0wq8hp0p.cloudfront.net)"]
    end

    subgraph AWSVPC ["☁️ AWS Virtual Private Cloud (VPC 10.0.0.0/16)"]
        subgraph PublicSubnet ["Public Subnet"]
            ALB["AWS Application Load Balancer\n(dsa-api-alb-prod)"]
        end

        subgraph PrivateSubnet ["Private Subnet"]
            subgraph EKSCluster ["Amazon EKS Cluster (dsa-swarm-eks-prod)"]
                subgraph Deployment ["Kubernetes Deployment (dsa-swarm-api)"]
                    API["Express Backend API\n(Port 3001)"]
                    
                    subgraph Swarm ["LangGraph Multi-Agent Swarm"]
                        Sup["Supervisor Router"]
                        Ret["Retriever Node"]
                        Code["CodeAnalyzer Node"]
                        Syn["Synthesizer Node"]
                    end
                end
            end
        end

        Secret["Kubernetes Secret\n(dsa-swarm-secrets)"]
    end

    subgraph ExternalIntegrations ["🧠 External AI Services & Data"]
        Pinecone["Pinecone Vector Database\n(768-dim Index: kshitij)"]
        GeminiPool["Google Gemini 2.5 Flash API\n(4-Key Rotation Pool • 60 RPM)"]
    end

    subgraph CICD ["🚀 CI/CD Pipeline"]
        GH["GitHub Repository"]
        GHA["GitHub Actions"]
        ECR["Amazon ECR Repository\n(dsa-swarm-app)"]
    end

    User -->|HTTPS Request| CF
    CF -->|Origin Request| ALB
    ALB -->|Target Group Port 3001| API
    API --> Swarm
    Secret -.->|Inject Env Variables| API
    Ret <-->|Vector Cosine Search| Pinecone
    Sup & Code & Syn <-->|Rotated Gemini API Calls| GeminiPool
    
    GH -->|Code Trigger| GHA
    GHA -->|Build & Push Docker Image| ECR
    ECR -->|kubectl rollout restart| Deployment
```

---

## 🔄 Multi-Agent Swarm Execution Flow

```mermaid
sequenceDiagram
    autonumber
    actor User as User Question
    participant Sup as 🔀 Supervisor Router Agent
    participant Ret as 🔍 Retriever Agent (Pinecone RAG)
    participant Code as ⚡ Code & Complexity Analyzer
    participant Syn as 🎨 Synthesizer Agent

    User->>Sup: "Explain BST insertion algorithm & complexity"
    Note over Sup: Analyzes query intent & selects route
    Sup-->>Sup: Decision: BOTH (Retrieve + Analyze Code)
    
    par Parallel / Sequential Agent Tasks
        Sup->>Ret: Query Vector Embeddings (Gemini 768-dim)
        Ret->>Ret: Pinecone Cosine Similarity Search (topK=6)
        Ret-->>Syn: Sanitized Vector Context
    and
        Sup->>Code: Code & Big-O Analysis Request
        Code->>Code: Generate Python/C++ solution + Space/Time Complexity
        Code-->>Syn: Algorithmic Code Breakdown
    end

    Syn->>Syn: Synthesize Document Context + Complexity Analysis
    Syn-->>User: Final Structured Markdown Response (~4.5s)
```

---

## 🚀 Key Architectural Features & Innovations

### 1. 4-Key API Rotation Pool (60 RPM Free Tier Quota)
- Google AI Studio limits free API keys to **15 Requests Per Minute (RPM)**. Because each multi-agent query makes 3 sequential Gemini calls, a single key exhausts after 4-5 queries.
- **Solution**: Built an automated round-robin rotation pool in `core/multiAgentGraph.js`. `GEMINI_API_KEY` accepts 4 comma-separated keys, boosting total capacity to **60 RPM (2,000 Requests/Day)**.

### 2. Low-Latency Response Capping (< 6s End-to-End)
- AWS CloudFront enforces a **30-second origin timeout**. Unconstrained LLM responses previously took >40s, triggering HTTP 504 errors.
- **Solution**: Added strict token limits (`maxOutputTokens: 1000-1500`) and prompt optimization across worker nodes, reducing complete swarm execution time to **3.5 - 5.8 seconds**.

### 3. AWS Infrastructure as Code (Terraform)
- **EKS Cluster**: `dsa-swarm-eks-prod` deployed on cost-optimized `t3.micro` EC2 worker nodes.
- **Security Groups**: Cross-security group rule permitting traffic from ALB (`sg-0f6c0742549033523`) directly to EKS pod ENIs (`sg-05473902fcbe589f8`).
- **Amazon ECR**: Container image repository `293693563278.dkr.ecr.us-east-1.amazonaws.com/dsa-swarm-app` with immutable version tagging.

---

## 📁 Repository Directory Structure

```
dsa-agent/
├── backend/                 # API Backend & Model Context Protocol (MCP)
│   ├── server.js            # Express API Server (Port 3001)
│   ├── mcp-server.js        # MCP Stdio Protocol Server
│   └── middleware/          # Security & text sanitizer middleware
├── core/                    # LangGraph Swarm & RAG Engine
│   ├── multiAgentGraph.js   # StateGraph Nodes (Supervisor, Retriever, CodeAnalyzer, Synthesizer)
│   ├── indexer.js           # PDF Ingestion & 768-dim Pinecone Vector Indexer
│   └── cliQuery.js          # Interactive CLI terminal chat
├── k8s/                     # Kubernetes Manifests
│   └── deployment.yaml      # EKS Deployment, ReplicaSet, Secrets & Probes
├── terraform/               # Infrastructure as Code
│   ├── main.tf              # EKS Cluster, VPC, Subnets & Node Group definitions
│   └── modules/             # VPC, EKS, ECR & Security Group modules
├── docs/                    # Knowledge base source documents
│   └── dsa.pdf              # DSA PDF reference textbook
├── src/                     # React 19 + Tailwind CSS Web Application
│   ├── components/          # Cyberpunk / Pinterest Glassmorphism UI components
│   └── App.jsx              # Tab navigation & Multi-agent visualization
├── Dockerfile               # Multi-stage container build (Vite + Express)
└── README.md                # Project technical documentation
```

---

## ⚡ Quick Start & Development

### 1. Installation
```bash
npm install
```

### 2. Environment Configuration
Create `.env` file from template:
```env
GEMINI_API_KEY=KEY1,KEY2,KEY3,KEY4
PINECONE_API_KEY=your_pinecone_key
PINECONE_INDEX_NAME=kshitij
GEMINI_MODEL=gemini-2.5-flash
GEMINI_EMBEDDING_MODEL=gemini-embedding-001
```

### 3. Pinecone Vector Document Indexing
```bash
npm run index
```

### 4. Local Execution
```bash
npm run server   # Starts Express API Backend (http://localhost:3001)
npm run dev      # Starts Vite React Frontend (http://localhost:3000)
```

---

## 🚢 AWS EKS Production Deployment Workflow

### 1. Build and Push Container Image to ECR
```powershell
docker build -t 293693563278.dkr.ecr.us-east-1.amazonaws.com/dsa-swarm-app:v9 .
docker push 293693563278.dkr.ecr.us-east-1.amazonaws.com/dsa-swarm-app:v9
```

### 2. Deploy to Kubernetes Cluster
```powershell
kubectl apply -f k8s/deployment.yaml
kubectl set image deployment/dsa-swarm-api dsa-swarm-api=293693563278.dkr.ecr.us-east-1.amazonaws.com/dsa-swarm-app:v9
kubectl rollout restart deployment dsa-swarm-api
```

### 3. Register Pod IP with AWS ALB Target Group
```cmd
aws elbv2 register-targets --region us-east-1 --target-group-arn arn:aws:elasticloadbalancing:us-east-1:293693563278:targetgroup/dsa-api-tg-prod/f82fa990dc4cfca2 --targets Id=<NEW_POD_IP>,Port=3001
```

---

## 📜 License
MIT License © 2026
