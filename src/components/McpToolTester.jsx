import React, { useState } from 'react';
import { Cpu, Play, RefreshCw } from 'lucide-react';
import { authFetch } from '../utils/apiClient';

const TOOLS = [
  { id: 'query_dsa_knowledge_base', label: 'query_dsa_knowledge_base', desc: 'Hybrid semantic + lexical search' },
  { id: 'search_dsa_problems', label: 'search_dsa_problems', desc: 'Search problem catalog' },
  { id: 'get_problem_context', label: 'get_problem_context', desc: 'Statement + related RAG chunks' },
  { id: 'analyze_algorithm_complexity', label: 'analyze_algorithm_complexity', desc: 'Big-O & optimization' },
  { id: 'analyze_code', label: 'analyze_code', desc: 'Bug & complexity analysis' },
  { id: 'generate_progressive_hints', label: 'generate_progressive_hints', desc: 'Hint-first guidance' },
  { id: 'validate_solution', label: 'validate_solution', desc: 'Sandbox or static validation' },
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
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-5 text-[var(--text-primary)]">
      <div className="surface-card rounded-2xl px-5 py-4 flex items-center gap-2.5 shadow-2xs">
        <Cpu className="w-4 h-4 text-[var(--primary-link)]" />
        <h2 className="text-sm font-semibold">MCP Tools</h2>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-5 space-y-2">
          {TOOLS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSelectedTool(t.id)}
              className={`w-full text-left px-4 py-3 rounded-2xl border transition-all ${
                selectedTool === t.id
                  ? 'surface-card border-[#80C9CB] ring-1 ring-[#80C9CB]'
                  : 'surface-card hover:border-[#80C9CB]/50'
              }`}
            >
              <div className="text-xs font-mono font-semibold">{t.label}</div>
              <div className="text-[11px] text-[var(--text-secondary)] mt-0.5">{t.desc}</div>
            </button>
          ))}
        </div>

        <div className="lg:col-span-7 space-y-4">
          <div className="surface-card rounded-2xl p-4 space-y-3 shadow-2xs">
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={problemKey}
                onChange={(e) => setProblemKey(e.target.value)}
                placeholder="problemKey (two-sum)"
                className="px-3 py-1.5 rounded-full bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs font-mono focus:outline-none focus:border-sky-500"
              />
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
                className="px-3 py-1.5 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs font-mono focus:outline-none"
              >
                <option value="python">python</option>
                <option value="javascript">javascript</option>
                <option value="cpp">cpp</option>
                <option value="java">java</option>
              </select>
              <button
                type="button"
                onClick={runTool}
                disabled={loading}
                className="ml-auto px-4 py-1.5 rounded-full bg-[#80C9CB] text-[#162122] text-xs font-semibold flex items-center gap-1.5 hover:opacity-90"
              >
                {loading ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
                Run
              </button>
            </div>

            <textarea
              rows={5}
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              className="w-full p-3 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] font-mono text-xs text-[var(--text-primary)] focus:outline-none focus:border-[#80C9CB]"
            />
          </div>

          <div className="surface-card rounded-2xl p-4 shadow-2xs">
            <div className="flex items-center justify-between text-xs font-mono text-[var(--text-secondary)] mb-2">
              <span>OUTPUT {user ? `(${user.role})` : ''}</span>
              <div className="flex items-center gap-2">
                {httpStatus === 401 && onOpenAuth && (
                  <button
                    type="button"
                    onClick={() => onOpenAuth('login')}
                    className="px-2.5 py-0.5 rounded-full bg-[#80C9CB] text-[#162122] font-sans font-semibold hover:opacity-90"
                  >
                    Sign in
                  </button>
                )}
                {httpStatus !== null && (
                  <span className={httpStatus < 400 ? 'text-[var(--primary-link)] font-semibold' : 'text-rose-500'}>
                    HTTP {httpStatus}
                  </span>
                )}
                {latency !== null && <span>{latency}ms</span>}
              </div>
            </div>
            <pre className="p-3 rounded-xl bg-[var(--code-bg)] text-xs font-mono text-[#EEF2F2] whitespace-pre-wrap max-h-96 overflow-y-auto">
              {result ? JSON.stringify(result, null, 2) : 'Run a tool to inspect JSON output.'}
            </pre>
          </div>
        </div>
      </div>
    </div>
  );
}
