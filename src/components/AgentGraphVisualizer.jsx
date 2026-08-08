import React, { useState } from 'react';
import { Bot, ArrowRight, Database, Code, CheckCircle2, Play, RefreshCw, Cpu, Layers } from 'lucide-react';

export default function AgentGraphVisualizer({ onRunSimulatedQuery }) {
  const [selectedNode, setSelectedNode] = useState('supervisor');
  const [testQuery, setTestQuery] = useState('How does Binary Search Tree insertion work with time complexity?');
  const [isRunning, setIsRunning] = useState(false);
  const [activeStep, setActiveStep] = useState(null);

  const nodes = [
    {
      id: 'start',
      title: 'START',
      role: 'Graph Entry Point',
      icon: Play,
      description: 'Receives user query and initial conversation state array.',
      color: 'bg-zinc-100 dark:bg-zinc-900 text-zinc-900 dark:text-white',
    },
    {
      id: 'supervisor',
      title: 'Supervisor Router Agent',
      role: 'Intent Classifier & Coordinator',
      icon: Bot,
      description: 'Uses Gemini 2.5 Flash to route query to RETRIEVE, ANALYZE_CODE, or BOTH.',
      color: 'bg-black text-white dark:bg-white dark:text-black',
    },
    {
      id: 'retriever',
      title: 'Retriever Agent',
      role: 'Pinecone Vector Search (768-dim)',
      icon: Database,
      description: 'Generates 768-dim embeddings using gemini-embedding-001 and queries Pinecone index kshitij.',
      color: 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-black',
    },
    {
      id: 'codeAnalyzer',
      title: 'Code Analyzer Agent',
      role: 'Big-O & Algorithm Engineer',
      icon: Code,
      description: 'Formulates optimal data structures, Time Complexity O(...), Space Complexity, and edge cases.',
      color: 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-black',
    },
    {
      id: 'synthesizer',
      title: 'Synthesizer Agent',
      role: 'Response Generator',
      icon: Cpu,
      description: 'Merges document context and algorithmic analysis into a clean final response.',
      color: 'bg-black text-white dark:bg-white dark:text-black',
    },
    {
      id: 'end',
      title: 'END',
      role: 'Graph Execution Complete',
      icon: CheckCircle2,
      description: 'Returns final answer string and appends to state conversation history.',
      color: 'bg-zinc-100 dark:bg-zinc-900 text-zinc-900 dark:text-white',
    },
  ];

  const handleRunSimulation = () => {
    setIsRunning(true);
    setActiveStep('start');
    
    setTimeout(() => setActiveStep('supervisor'), 600);
    setTimeout(() => setActiveStep('retriever'), 1200);
    setTimeout(() => setActiveStep('codeAnalyzer'), 1800);
    setTimeout(() => setActiveStep('synthesizer'), 2400);
    setTimeout(() => {
      setActiveStep('end');
      setIsRunning(false);
      onRunSimulatedQuery(testQuery);
    }, 3000);
  };

  const currentNodeObj = nodes.find((n) => n.id === selectedNode) || nodes[1];

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      {/* Top Banner */}
      <div className="bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-3xl p-6 mb-8 shadow-sm">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <Layers className="w-5 h-5 text-black dark:text-white" />
              <h2 className="text-xl font-bold text-zinc-900 dark:text-white">
                LangGraph Multi-Agent StateGraph Workflow
              </h2>
            </div>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Interactive visualizer of compiled <code className="font-mono text-black dark:text-white">multiAgentSwarmApp</code> pipeline.
            </p>
          </div>

          {/* Quick Simulation Input */}
          <div className="flex items-center gap-2 w-full md:w-auto">
            <input
              type="text"
              value={testQuery}
              onChange={(e) => setTestQuery(e.target.value)}
              placeholder="Enter test prompt..."
              className="flex-1 md:w-72 px-3.5 py-2 text-xs bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-full text-zinc-900 dark:text-white focus:outline-none focus:border-zinc-400"
            />
            <button
              onClick={handleRunSimulation}
              disabled={isRunning}
              className="flex items-center gap-1.5 px-4 py-2 rounded-full bg-black hover:bg-zinc-800 text-white dark:bg-white dark:hover:bg-zinc-200 dark:text-black text-xs font-semibold shadow-sm transition-all disabled:opacity-50 whitespace-nowrap"
            >
              {isRunning ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5 fill-current" />}
              <span>{isRunning ? 'Stepping...' : 'Simulate Graph'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Visual Graph Diagram */}
      <div className="bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-3xl p-8 mb-8 shadow-sm">
        <h3 className="text-xs font-mono font-semibold uppercase tracking-wider text-zinc-400 dark:text-zinc-500 mb-6">
          Compiled Graph Nodes & Flow
        </h3>

        <div className="flex flex-col lg:flex-row items-center justify-between gap-4 overflow-x-auto pb-4">
          {nodes.map((node, index) => {
            const Icon = node.icon;
            const isSelected = selectedNode === node.id;
            const isActive = activeStep === node.id;

            return (
              <React.Fragment key={node.id}>
                {/* Node Box */}
                <div
                  onClick={() => setSelectedNode(node.id)}
                  className={`relative flex-1 min-w-[170px] p-4 rounded-2xl border transition-all cursor-pointer ${
                    isActive
                      ? 'ring-2 ring-black dark:ring-white scale-105 shadow-md'
                      : isSelected
                      ? 'border-zinc-900 dark:border-white bg-zinc-50 dark:bg-zinc-900/50 shadow-sm'
                      : 'border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 hover:border-zinc-400'
                  }`}
                >
                  {isActive && (
                    <span className="absolute -top-2 right-3 flex h-3 w-3">
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                      <span className="relative inline-flex rounded-full h-3 w-3 bg-emerald-500"></span>
                    </span>
                  )}

                  <div className="flex items-center gap-2.5 mb-2">
                    <div className={`p-2 rounded-xl ${node.color}`}>
                      <Icon className="w-4 h-4" />
                    </div>
                    <span className="text-xs font-mono font-bold text-zinc-900 dark:text-white">
                      {node.title}
                    </span>
                  </div>
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400 line-clamp-1">
                    {node.role}
                  </p>
                </div>

                {/* Arrow Divider */}
                {index < nodes.length - 1 && (
                  <div className="hidden lg:flex items-center justify-center text-zinc-300 dark:text-zinc-700">
                    <ArrowRight className="w-5 h-5" />
                  </div>
                )}
              </React.Fragment>
            );
          })}
        </div>
      </div>

      {/* Selected Node Details Inspector */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="md:col-span-2 bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-3xl p-6 shadow-sm">
          <div className="flex items-center gap-3 mb-4">
            <div className={`p-2.5 rounded-2xl ${currentNodeObj.color}`}>
              {React.createElement(currentNodeObj.icon, { className: 'w-5 h-5' })}
            </div>
            <div>
              <h4 className="text-lg font-bold text-zinc-900 dark:text-white">
                {currentNodeObj.title}
              </h4>
              <p className="text-xs font-mono text-zinc-500 dark:text-zinc-400">
                Node ID: <code className="text-black dark:text-white">{currentNodeObj.id}</code>
              </p>
            </div>
          </div>

          <p className="text-xs text-zinc-700 dark:text-zinc-300 leading-relaxed mb-6">
            {currentNodeObj.description}
          </p>

          <div className="bg-zinc-900 text-zinc-100 rounded-2xl p-4 font-mono text-[11px]">
            <span className="text-zinc-500">// LangGraph Node Execution State Reducer</span>
            <pre className="text-emerald-400 mt-2">
{`const ${currentNodeObj.id}Node = async (state: SwarmState) => {
  // Input: state.userQuery & state.history
  // Logic: Execution inside ${currentNodeObj.title}
  return {
    ${currentNodeObj.id === 'supervisor' ? 'nextRoute: "BOTH"' : currentNodeObj.id === 'retriever' ? 'retrievedContext: string' : currentNodeObj.id === 'codeAnalyzer' ? 'codeAnalysis: string' : 'finalAnswer: string'}
  };
};`}
            </pre>
          </div>
        </div>

        {/* State Schema Card */}
        <div className="bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-3xl p-6 shadow-sm flex flex-col justify-between">
          <div>
            <h4 className="text-sm font-bold text-zinc-900 dark:text-white mb-2">
              LangGraph State Schema
            </h4>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mb-4">
              Fields stored in <code className="font-mono text-black dark:text-white">SwarmState</code> during workflow execution:
            </p>
            <ul className="space-y-2 text-xs font-mono text-zinc-700 dark:text-zinc-300">
              <li className="flex justify-between p-2 rounded-xl bg-zinc-100 dark:bg-zinc-900">
                <span>userQuery</span>
                <span className="text-zinc-400">string</span>
              </li>
              <li className="flex justify-between p-2 rounded-xl bg-zinc-100 dark:bg-zinc-900">
                <span>nextRoute</span>
                <span className="text-zinc-400">RETRIEVE | ANALYZE</span>
              </li>
              <li className="flex justify-between p-2 rounded-xl bg-zinc-100 dark:bg-zinc-900">
                <span>retrievedContext</span>
                <span className="text-zinc-400">string (Pinecone)</span>
              </li>
              <li className="flex justify-between p-2 rounded-xl bg-zinc-100 dark:bg-zinc-900">
                <span>codeAnalysis</span>
                <span className="text-zinc-400">string (Big-O)</span>
              </li>
              <li className="flex justify-between p-2 rounded-xl bg-zinc-100 dark:bg-zinc-900">
                <span>finalAnswer</span>
                <span className="text-zinc-400">string</span>
              </li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
