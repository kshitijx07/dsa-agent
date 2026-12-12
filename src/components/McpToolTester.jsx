import React, { useState } from 'react';
import { Cpu, Play, RefreshCw } from 'lucide-react';
import { authFetch } from '../utils/apiClient';

const TOOLS = [
  { id: 'query_dsa_knowledge_base', label: 'query_dsa_knowledge_base', desc: 'Hybrid pgvector + FTS + RRF search' },
  { id: 'search_dsa_problems', label: 'search_dsa_problems', desc: 'Search seeded & imported problems' },
  { id: 'get_problem_context', label: 'get_problem_context', desc: 'Problem statement + related RAG chunks' },
  { id: 'analyze_algorithm_complexity', label: 'analyze_algorithm_complexity', desc: 'Big-O & optimization analysis' },
  { id: 'analyze_code', label: 'analyze_code', desc: 'Bug detection + complexity evaluation' },
  { id: 'generate_progressive_hints', label: 'generate_progressive_hints', desc: 'Hint-first tiered guidance' },
  { id: 'validate_solution', label: 'validate_solution', desc: 'Isolated sandbox / static validation' },
];

export default function McpToolTester({ user = null, onOpenAuth = null }) {
  const [selectedTool, setSelectedTool] = useState('query_dsa_knowledge_base');
  const [inputText, setInputText] = useState('Binary Search Tree time complexity');
  const [problemKey, setProblemKey] = useState('two-sum');
  const [language, setLanguage] = useState('python');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [httpStatus, setHttpStatus] = useState(null);
  const [latency, setLatency] = useState(null);

  const runTool = async () => {
    setLoading(true);
    setResult(null);
    setHttpStatus(null);
    const t0 = performance.now();
    try {
      let res;
      if (selectedTool === 'query_dsa_knowledge_base') {
        res = await authFetch('/api/v1/mcp/query', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ query: inputText, topK: 5, mode: 'hybrid' }),
        });
      } else if (selectedTool === 'search_dsa_problems') {
        res = await authFetch(`/api/v1/problems?q=${encodeURIComponent(inputText)}`);
      } else if (selectedTool === 'get_problem_context') {
        res = await authFetch(`/api/v1/problems/${encodeURIComponent(problemKey)}`);
      } else if (selectedTool === 'analyze_algorithm_complexity' || selectedTool === 'analyze_code') {
        res = await authFetch('/api/v1/mcp/analyze', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ codeOrDescription: inputText, language }),
        });
      } else if (selectedTool === 'generate_progressive_hints') {
        res = await authFetch('/api/v1/hints', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ problemKey, problemStatement: inputText, hintLevel: 2, language }),
        });
      } else {
        res = await authFetch('/api/v1/validate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ code: inputText, language, problemKey, execute: true }),
        });
      }
      setHttpStatus(res.status);
      const data = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
      setResult(data);
    } catch (err) {
      setResult({ error: err.message });
    } finally {
      setLatency(Math.round(performance.now() - t0));
      setLoading(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6 text-white">
      <div className="bg-[#0e1017]/95 border border-zinc-800 rounded-3xl p-5 flex items-center gap-3">
        <Cpu className="w-5 h-5 text-blue-400" />
        <h2 className="text-base font-semibold">MCP Tools</h2>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 space-y-3">
          {TOOLS.map((t) => (
            <button
              key={t.id}
              onClick={() => setSelectedTool(t.id)}
              className={`w-full text-left p-3.5 rounded-2xl border transition-all ${
                selectedTool === t.id
                  ? 'border-blue-500 bg-blue-950/25'
                  : 'border-zinc-800 bg-[#0e1017]/90 hover:border-zinc-600'
              }`}
            >
              <div className="text-xs font-mono font-bold text-white">{t.label}</div>
              <div className="text-[11px] text-zinc-400 mt-0.5">{t.desc}</div>
            </button>
          ))}
        </div>

        <div className="lg:col-span-7 space-y-4">
          <div className="bg-[#0e1017]/95 border border-zinc-800 rounded-2xl p-5 space-y-3">
            <div className="flex flex-wrap gap-2">
              <input
                type="text"
                value={problemKey}
                onChange={(e) => setProblemKey(e.target.value)}
                placeholder="problemKey (e.g. two-sum)"
                className="px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs font-mono"
              />
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
                className="px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs font-mono"
              >
                <option value="python">python</option>
                <option value="javascript">javascript</option>
                <option value="cpp">cpp</option>
                <option value="java">java</option>
              </select>
              <button
                onClick={runTool}
                disabled={loading}
                className="ml-auto px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-xs font-bold flex items-center gap-1.5"
              >
                {loading ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
                Execute Tool
              </button>
            </div>

            <textarea
              rows={5}
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              className="w-full p-3 rounded-xl bg-zinc-950 border border-zinc-800 font-mono text-xs text-zinc-200"
            />
          </div>

          <div className="bg-[#0e1017]/95 border border-zinc-800 rounded-2xl p-5">
            <div className="flex items-center justify-between text-xs font-mono text-zinc-400 mb-2">
              <span>TOOL OUTPUT {user ? `(${user.role})` : ''}</span>
              <div className="flex items-center gap-2">
                {httpStatus === 401 && onOpenAuth && (
                  <button
                    type="button"
                    onClick={() => onOpenAuth('login')}
                    className="px-2 py-0.5 rounded bg-rose-600 text-white font-sans font-semibold hover:bg-rose-500"
                  >
                    Sign in
                  </button>
                )}
                {httpStatus !== null && (
                  <span className={httpStatus < 400 ? 'text-emerald-400' : 'text-rose-400'}>
                    HTTP {httpStatus}
                  </span>
                )}
                {latency !== null && <span>{latency}ms</span>}
              </div>
            </div>
            <pre className="text-xs font-mono text-emerald-300 whitespace-pre-wrap max-h-96 overflow-y-auto">
              {result ? JSON.stringify(result, null, 2) : 'Run a tool to inspect structured JSON output.'}
            </pre>
          </div>
        </div>
      </div>
    </div>
  );
}
