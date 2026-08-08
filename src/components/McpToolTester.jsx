import * as React from 'react';
import { useState } from 'react';
import { Cpu, Search, Code2, Play, Terminal, CheckCircle, AlertCircle, RefreshCw } from 'lucide-react';

export default function McpToolTester() {
  const [selectedTool, setSelectedTool] = useState('query_dsa_knowledge_base');
  const [ragQuery, setRagQuery] = useState('Binary Search Tree search time complexity');
  const [topK, setTopK] = useState(4);
  const [codeSnippet, setCodeSnippet] = useState(`function quicksort(arr) {
  if (arr.length <= 1) return arr;
  const pivot = arr[arr.length - 1];
  const left = [], right = [];
  for (let i = 0; i < arr.length - 1; i++) {
    if (arr[i] < pivot) left.push(arr[i]);
    else right.push(arr[i]);
  }
  return [...quicksort(left), pivot, ...quicksort(right)];
}`);
  
  const [isLoading, setIsLoading] = useState(false);
  const [mcpResult, setMcpResult] = useState(null);
  const [latency, setLatency] = useState(null);

  const handleExecuteMcpTool = async () => {
    setIsLoading(true);
    setMcpResult(null);
    const startTime = performance.now();

    try {
      if (selectedTool === 'query_dsa_knowledge_base') {
        const res = await fetch('/api/mcp/query', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ query: ragQuery, topK }),
        });
        const data = await res.json();
        setMcpResult(data);
      } else {
        const res = await fetch('/api/mcp/analyze', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ codeOrDescription: codeSnippet }),
        });
        const data = await res.json();
        setMcpResult(data);
      }
    } catch (err) {
      setMcpResult({ error: err.message });
    } finally {
      const endTime = performance.now();
      setLatency(Math.round(endTime - startTime));
      setIsLoading(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      {/* Banner */}
      <div className="bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-3xl p-6 mb-8 shadow-sm">
        <div className="flex items-center gap-3 mb-2">
          <div className="p-2 rounded-xl bg-black text-white dark:bg-white dark:text-black">
            <Cpu className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-xl font-bold text-zinc-900 dark:text-white">
              Model Context Protocol (MCP) Tools Tester
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Directly invoke registered MCP tools from <code className="font-mono text-black dark:text-white">mcp-server.js</code> over stdio / API.
            </p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Left Column: Tool Config */}
        <div className="lg:col-span-5 space-y-6">
          {/* Tool Selector */}
          <div className="bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-3xl p-6 shadow-sm">
            <h3 className="text-xs font-mono font-semibold uppercase tracking-wider text-zinc-400 dark:text-zinc-500 mb-4">
              Select MCP Tool
            </h3>

            <div className="space-y-3">
              <button
                onClick={() => setSelectedTool('query_dsa_knowledge_base')}
                className={`w-full flex items-start gap-3 p-3.5 rounded-2xl border transition-all text-left ${
                  selectedTool === 'query_dsa_knowledge_base'
                    ? 'border-black dark:border-white bg-zinc-50 dark:bg-zinc-900'
                    : 'border-zinc-200 dark:border-zinc-800 hover:border-zinc-400'
                }`}
              >
                <Search className="w-4 h-4 mt-0.5 text-zinc-700 dark:text-zinc-300" />
                <div>
                  <h4 className="text-xs font-bold text-zinc-900 dark:text-white">
                    query_dsa_knowledge_base
                  </h4>
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400 leading-normal mt-0.5">
                    Pinecone semantic vector similarity search (768-dim embeddings).
                  </p>
                </div>
              </button>

              <button
                onClick={() => setSelectedTool('analyze_algorithm_complexity')}
                className={`w-full flex items-start gap-3 p-3.5 rounded-2xl border transition-all text-left ${
                  selectedTool === 'analyze_algorithm_complexity'
                    ? 'border-black dark:border-white bg-zinc-50 dark:bg-zinc-900'
                    : 'border-zinc-200 dark:border-zinc-800 hover:border-zinc-400'
                }`}
              >
                <Code2 className="w-4 h-4 mt-0.5 text-zinc-700 dark:text-zinc-300" />
                <div>
                  <h4 className="text-xs font-bold text-zinc-900 dark:text-white">
                    analyze_algorithm_complexity
                  </h4>
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400 leading-normal mt-0.5">
                    Evaluates Big-O time complexity, space, and optimal data structures.
                  </p>
                </div>
              </button>
            </div>
          </div>

          {/* Input Form */}
          <div className="bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-3xl p-6 shadow-sm">
            <h3 className="text-xs font-mono font-semibold uppercase tracking-wider text-zinc-400 dark:text-zinc-500 mb-4">
              Tool Input Arguments
            </h3>

            {selectedTool === 'query_dsa_knowledge_base' ? (
              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                    Query String:
                  </label>
                  <input
                    type="text"
                    value={ragQuery}
                    onChange={(e) => setRagQuery(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-xs bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl text-zinc-900 dark:text-white focus:outline-none focus:border-black dark:focus:border-white"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                    Top K Matches: {topK}
                  </label>
                  <input
                    type="range"
                    min="1"
                    max="10"
                    value={topK}
                    onChange={(e) => setTopK(e.target.value)}
                    className="w-full text-black accent-black dark:accent-white cursor-pointer"
                  />
                </div>
              </div>
            ) : (
              <div>
                <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                  Code Snippet / Algorithm:
                </label>
                <textarea
                  rows={6}
                  value={codeSnippet}
                  onChange={(e) => setCodeSnippet(e.target.value)}
                  className="w-full p-3 font-mono text-xs bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl text-zinc-900 dark:text-white focus:outline-none focus:border-black dark:focus:border-white"
                />
              </div>
            )}

            <button
              onClick={handleExecuteMcpTool}
              disabled={isLoading}
              className="mt-6 w-full flex items-center justify-center gap-2 py-3 rounded-full bg-black hover:bg-zinc-800 text-white dark:bg-white dark:hover:bg-zinc-200 dark:text-black text-xs font-bold transition-all shadow-sm disabled:opacity-50"
            >
              {isLoading ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>Executing MCP Tool...</span>
                </>
              ) : (
                <>
                  <Play className="w-4 h-4 fill-current" />
                  <span>Execute MCP Tool</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Right Column: Execution Output Console */}
        <div className="lg:col-span-7">
          <div className="bg-zinc-950 border border-zinc-800 rounded-3xl p-6 shadow-md h-full flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between gap-2 pb-4 mb-4 border-b border-zinc-800">
                <div className="flex items-center gap-2">
                  <Terminal className="w-4 h-4 text-emerald-400" />
                  <span className="text-xs font-mono font-bold text-white">
                    MCP Execution Result
                  </span>
                </div>
                {latency && (
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-zinc-900 text-zinc-400 border border-zinc-800">
                    Latency: {latency} ms
                  </span>
                )}
              </div>

              {isLoading ? (
                <div className="flex flex-col items-center justify-center py-20 text-zinc-500 font-mono text-xs gap-3">
                  <RefreshCw className="w-6 h-6 animate-spin text-emerald-400" />
                  <span>Calling tool handler in mcp-server.js...</span>
                </div>
              ) : mcpResult ? (
                <div className="font-mono text-xs leading-relaxed overflow-x-auto text-zinc-200">
                  {selectedTool === 'query_dsa_knowledge_base' && mcpResult.matches ? (
                    <div className="space-y-4">
                      <div className="text-emerald-400 font-bold">
                        Found {mcpResult.matches.length} Pinecone Vector Matches:
                      </div>
                      {mcpResult.matches.map((match) => (
                        <div key={match.id} className="bg-zinc-900/80 border border-zinc-800 rounded-2xl p-4 space-y-1.5">
                          <div className="flex justify-between text-[11px] text-zinc-400">
                            <span>Rank #{match.rank}</span>
                            <span>Score: {(match.score * 100).toFixed(1)}%</span>
                          </div>
                          <p className="text-zinc-300 whitespace-pre-wrap">{match.text}</p>
                        </div>
                      ))}
                    </div>
                  ) : selectedTool === 'analyze_algorithm_complexity' && mcpResult.analysis ? (
                    <div className="whitespace-pre-wrap text-zinc-300">
                      {mcpResult.analysis}
                    </div>
                  ) : (
                    <pre className="text-red-400">{JSON.stringify(mcpResult, null, 2)}</pre>
                  )}
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center py-20 text-zinc-600 font-mono text-xs gap-2">
                  <Cpu className="w-8 h-8 opacity-40" />
                  <span>Click "Execute MCP Tool" to view output</span>
                </div>
              )}
            </div>

            <div className="pt-4 mt-6 border-t border-zinc-900 text-[10px] font-mono text-zinc-500 flex justify-between">
              <span>Stdio Server Transport</span>
              <span>Model Context Protocol v1.6</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
