import React, { useState } from 'react';
import { Bot, Database, Code, CheckCircle2, Play, Cpu, Layers, ShieldCheck, Compass } from 'lucide-react';

const NODES = [
  {
    id: 'intentClassifier',
    title: '1. Intent Classifier',
    role: 'Supervisor Router',
    icon: Bot,
    description: 'Classifies into CONCEPTUAL_DSA, PROBLEM_SOLVING, CODE_ANALYSIS, DEBUGGING, PROBLEM_LOOKUP, or MULTI_CAPABILITY.',
  },
  {
    id: 'queryPlanner',
    title: '2. Query Planner',
    role: 'Constraints & Retrieval Plan',
    icon: Compass,
    description: 'Extracts problem constraints, input traits, target language (C++/Java/Python/JS), topics, and 1-3 retrieval queries.',
  },
  {
    id: 'retrievalAgent',
    title: '3. Retrieval Agent',
    role: 'pgvector + FTS + RRF',
    icon: Database,
    description: 'Runs dense cosine similarity + PostgreSQL tsvector GIN lexical search, fuses via RRF, reranks, and expands parent sections.',
  },
  {
    id: 'problemSolver',
    title: '4. Problem Solver',
    role: 'Algorithmic Reasoning',
    icon: Cpu,
    description: 'Identifies patterns, compares trade-offs, produces pseudocode, multi-language code, and 3 progressive hints.',
  },
  {
    id: 'codeAnalyzer',
    title: '5. Code Analyzer',
    role: 'Debugging & Big-O',
    icon: Code,
    description: 'Evaluates untrusted user code for logical bugs, unhandled edge cases, time/space complexity, and optimizations.',
  },
  {
    id: 'validator',
    title: '6. Validation Agent',
    role: 'Consistency & Sandbox',
    icon: ShieldCheck,
    description: 'Checks complexity/constraint consistency, citation grounding, and executes isolated Docker sandbox checks when enabled.',
  },
  {
    id: 'synthesizer',
    title: '7. Synthesizer & Checkpoint',
    role: 'PgCheckpointer + Output',
    icon: CheckCircle2,
    description: 'Synthesizes verified Markdown with [source:chunk] citations, honors Hint-First mode, and saves PostgreSQL state checkpoints.',
  },
];

export default function AgentGraphVisualizer({ onRunSimulatedQuery }) {
  const [selectedNode, setSelectedNode] = useState('intentClassifier');
  const [testQuery, setTestQuery] = useState('Solve 0/1 Knapsack and validate Python solution');
  const [activeStep, setActiveStep] = useState(null);
  const [isRunning, setIsRunning] = useState(false);

  const handleSimulate = () => {
    setIsRunning(true);
    NODES.forEach((n, i) => {
      setTimeout(() => {
        setActiveStep(n.id);
        setSelectedNode(n.id);
        if (i === NODES.length - 1) {
          setIsRunning(false);
          if (onRunSimulatedQuery) onRunSimulatedQuery(testQuery);
        }
      }, i * 450);
    });
  };

  const activeObj = NODES.find((n) => n.id === selectedNode) || NODES[0];

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6 text-white">
      <div className="bg-[#0e1017]/95 border border-zinc-800 rounded-3xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold flex items-center gap-2">
            <Layers className="w-5 h-5 text-blue-400" />
            7-Node LangGraph Multi-Agent StateGraph
          </h2>
          <p className="text-xs text-zinc-400 mt-1">
            Typed SwarmState with conditional routing, parallel retrieval/analysis branches, token/call caps, and PostgreSQL checkpointing.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <input
            type="text"
            value={testQuery}
            onChange={(e) => setTestQuery(e.target.value)}
            className="px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs w-72"
          />
          <button
            onClick={handleSimulate}
            disabled={isRunning}
            className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-xs font-bold flex items-center gap-1.5"
          >
            <Play className="w-3.5 h-3.5" /> Run in Chat
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {NODES.map((node) => {
          const Icon = node.icon;
          const isSelected = selectedNode === node.id;
          const isPulse = activeStep === node.id;
          return (
            <button
              key={node.id}
              onClick={() => setSelectedNode(node.id)}
              className={`text-left p-4 rounded-2xl border transition-all ${
                isPulse
                  ? 'border-emerald-400 bg-emerald-950/20'
                  : isSelected
                  ? 'border-blue-500 bg-blue-950/20'
                  : 'border-zinc-800 bg-[#0e1017]/90 hover:border-zinc-600'
              }`}
            >
              <div className="flex items-center gap-2.5 mb-2">
                <div className="p-2 rounded-xl bg-zinc-900 border border-zinc-700">
                  <Icon className="w-4 h-4 text-blue-400" />
                </div>
                <div>
                  <div className="text-xs font-bold">{node.title}</div>
                  <div className="text-[10px] font-mono text-zinc-400">{node.role}</div>
                </div>
              </div>
              <p className="text-[11px] text-zinc-400 leading-relaxed">{node.description}</p>
            </button>
          );
        })}
      </div>

      <div className="bg-[#0e1017]/95 border border-zinc-800 rounded-2xl p-5">
        <div className="text-xs font-mono text-blue-400 mb-1">SELECTED NODE CONTRACT</div>
        <div className="text-sm font-bold">{activeObj.title} — {activeObj.role}</div>
        <p className="text-xs text-zinc-300 mt-1">{activeObj.description}</p>
      </div>
    </div>
  );
}
