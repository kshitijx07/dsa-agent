import React, { useState, useEffect } from 'react';
import { Code2, Play, Lightbulb, ShieldCheck, Bug, Sparkles, Clock, HardDrive, RefreshCw } from 'lucide-react';
import { authFetch, apiJson } from '../utils/apiClient';
import MarkdownRenderer from './MarkdownRenderer';

const DEFAULT_TEMPLATES = {
  python: `def solve(nums, target):\n    seen = {}\n    for i, x in enumerate(nums):\n        if target - x in seen:\n            return [seen[target - x], i]\n        seen[x] = i\n    return []\n`,
  javascript: `function solve(nums, target) {\n  const seen = new Map();\n  for (let i = 0; i < nums.length; i++) {\n    const comp = target - nums[i];\n    if (seen.has(comp)) return [seen.get(comp), i];\n    seen.set(nums[i], i);\n  }\n  return [];\n}\n`,
  cpp: `#include <bits/stdc++.h>\nusing namespace std;\nint main() {\n    // Write C++17 solution\n    return 0;\n}\n`,
  java: `public class Main {\n    public static void main(String[] args) {\n        // Write Java 21 solution\n    }\n}\n`,
};

export default function ProblemSolverWorkspace({ initialCode = '', user = null, onOpenAuth = null }) {
  const [problems, setProblems] = useState([]);
  const [selectedProblemKey, setSelectedProblemKey] = useState('two-sum');
  const [customStatement, setCustomStatement] = useState(
    'Given an array of integers nums and an integer target, return indices of the two numbers such that they add up to target.'
  );
  const [constraintsText, setConstraintsText] = useState('');
  const [language, setLanguage] = useState('python');
  const [code, setCode] = useState(initialCode || DEFAULT_TEMPLATES.python);
  const [hintLevel, setHintLevel] = useState(1);
  const [hints, setHints] = useState([]);
  const [analysis, setAnalysis] = useState(null);
  const [validation, setValidation] = useState(null);
  const [swarmOutput, setSwarmOutput] = useState(null);
  const [loadingAction, setLoadingAction] = useState('');
  const [actionError, setActionError] = useState('');
  const [needsAuth, setNeedsAuth] = useState(false);

  useEffect(() => {
    if (initialCode) setCode(initialCode);
  }, [initialCode]);

  useEffect(() => {
    authFetch('/api/v1/problems')
      .then((r) => (r.ok ? r.json() : { problems: [] }))
      .then((d) => {
        if (Array.isArray(d.problems) && d.problems.length > 0) {
          setProblems(d.problems);
          setSelectedProblemKey(d.problems[0].problem_key);
          setCustomStatement(d.problems[0].statement);
          setConstraintsText(d.problems[0].constraints_text || '');
        }
      })
      .catch(() => {});
  }, []);

  const handleSelectProblem = async (key) => {
    setSelectedProblemKey(key);
    setHintLevel(1);
    setHints([]);
    setValidation(null);
    setActionError('');
    if (!key) {
      setConstraintsText('');
      return;
    }
    const found = problems.find((p) => p.problem_key === key);
    if (found) {
      setCustomStatement(found.statement);
      setConstraintsText(found.constraints_text || '');
    }
    try {
      const detail = await apiJson(`/api/v1/problems/${encodeURIComponent(key)}`);
      if (detail?.problem?.statement) setCustomStatement(detail.problem.statement);
      if (detail?.problem?.constraints_text) setConstraintsText(detail.problem.constraints_text);
    } catch {
      // keep local catalog data if offline
    }
  };

  const handleLanguageChange = (lang) => {
    setLanguage(lang);
    setCode(DEFAULT_TEMPLATES[lang] || '');
  };

  const handleErr = (err) => {
    setActionError(err.message);
    setNeedsAuth(err.status === 401);
  };

  const handleGetHints = async () => {
    setLoadingAction('hints');
    setActionError('');
    setNeedsAuth(false);
    try {
      const data = await apiJson('/api/v1/hints', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          problemKey: selectedProblemKey || null,
          problemStatement: customStatement,
          hintLevel,
          language,
        }),
      });
      setHints(data.hints || []);
      setHintLevel((prev) => Math.min(3, prev + 1));
    } catch (err) {
      handleErr(err);
    } finally {
      setLoadingAction('');
    }
  };

  const handleAnalyzeCode = async () => {
    setLoadingAction('analyze');
    setActionError('');
    setNeedsAuth(false);
    try {
      const data = await apiJson('/api/v1/mcp/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ codeOrDescription: code, language }),
      });
      setAnalysis(data.analysis || data);
    } catch (err) {
      handleErr(err);
    } finally {
      setLoadingAction('');
    }
  };

  const handleValidateSandbox = async () => {
    setLoadingAction('validate');
    setActionError('');
    setNeedsAuth(false);
    try {
      const data = await apiJson('/api/v1/validate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code,
          language,
          problemKey: selectedProblemKey || null,
          execute: true,
        }),
      });
      setValidation(data);
    } catch (err) {
      handleErr(err);
    } finally {
      setLoadingAction('');
    }
  };

  const handleSolveWithSwarm = async () => {
    setLoadingAction('solve');
    setActionError('');
    setNeedsAuth(false);
    try {
      const data = await apiJson('/api/v1/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: customStatement,
          submittedCode: code,
          language,
          problemKey: selectedProblemKey || null,
          executeCode: false,
          threadId: `workspace-${user?.id || 'guest'}-${selectedProblemKey || 'custom'}`,
        }),
      });
      setSwarmOutput(data);
    } catch (err) {
      handleErr(err);
    } finally {
      setLoadingAction('');
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6 text-white">
      <div className="bg-[#0e1017]/95 border border-zinc-800 rounded-3xl p-6 shadow-xl">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <h2 className="text-base font-semibold flex items-center gap-2">
            <Code2 className="w-4 h-4 text-blue-400" />
            Code Workspace
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={selectedProblemKey}
              onChange={(e) => handleSelectProblem(e.target.value)}
              className="px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-700 text-xs text-white"
            >
              {problems.length === 0 ? (
                <option value="two-sum">Two Sum (Seed)</option>
              ) : (
                problems.map((p) => (
                  <option key={p.problem_key} value={p.problem_key}>
                    {p.title} ({p.difficulty})
                  </option>
                ))
              )}
              <option value="">Custom Problem</option>
            </select>

            <select
              value={language}
              onChange={(e) => handleLanguageChange(e.target.value)}
              className="px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-700 text-xs font-mono text-blue-300"
            >
              <option value="python">Python 3</option>
              <option value="javascript">JavaScript</option>
              <option value="cpp">C++17</option>
              <option value="java">Java 21</option>
            </select>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 space-y-4">
          <div className="bg-[#0e1017]/95 border border-zinc-800 rounded-2xl p-4 space-y-2">
            <label className="text-[11px] font-mono uppercase text-zinc-400">Problem Statement & Constraints</label>
            <textarea
              rows={4}
              value={customStatement}
              onChange={(e) => setCustomStatement(e.target.value)}
              className="w-full p-3 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-zinc-200 focus:outline-none focus:border-blue-500"
            />
            {constraintsText && (
              <div className="text-[11px] font-mono text-zinc-400 pt-1">
                Constraints: {constraintsText}
              </div>
            )}
          </div>

          {actionError && (
            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300 flex items-center justify-between gap-2">
              <span>{actionError}</span>
              {needsAuth && onOpenAuth && (
                <button
                  type="button"
                  onClick={() => onOpenAuth('login')}
                  className="px-2.5 py-1 rounded-lg bg-rose-600 text-white font-semibold hover:bg-rose-500 shrink-0"
                >
                  Sign in
                </button>
              )}
            </div>
          )}

          <div className="bg-[#0e1017]/95 border border-zinc-800 rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <label className="text-[11px] font-mono uppercase text-zinc-400">Solution / Debug Code ({language})</label>
              <div className="flex flex-wrap gap-2">
                <button
                  onClick={handleGetHints}
                  disabled={Boolean(loadingAction)}
                  className="px-3 py-1.5 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-300 text-xs font-semibold flex items-center gap-1.5 hover:bg-amber-500/25"
                >
                  <Lightbulb className="w-3.5 h-3.5" />
                  Hint ({Math.min(3, hintLevel)}/3)
                </button>
                <button
                  onClick={handleAnalyzeCode}
                  disabled={Boolean(loadingAction)}
                  className="px-3 py-1.5 rounded-lg bg-zinc-800 border border-zinc-700 text-zinc-200 text-xs font-semibold flex items-center gap-1.5 hover:bg-zinc-700"
                >
                  <Bug className="w-3.5 h-3.5" />
                  Analyze
                </button>
                <button
                  onClick={handleValidateSandbox}
                  disabled={Boolean(loadingAction)}
                  className="px-3 py-1.5 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs font-semibold flex items-center gap-1.5 hover:bg-emerald-500/25"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Validate
                </button>
                <button
                  onClick={handleSolveWithSwarm}
                  disabled={Boolean(loadingAction)}
                  className="px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-semibold flex items-center gap-1.5 hover:bg-blue-500"
                >
                  {loadingAction === 'solve' ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
                  Ask Swarm
                </button>
              </div>
            </div>
            <textarea
              rows={13}
              value={code}
              onChange={(e) => setCode(e.target.value)}
              spellCheck={false}
              className="w-full p-3.5 rounded-xl bg-zinc-950 border border-zinc-800 font-mono text-xs text-emerald-300 focus:outline-none focus:border-blue-500"
            />
          </div>
        </div>

        <div className="lg:col-span-6 space-y-4">
          {hints.length > 0 && (
            <div className="bg-amber-950/20 border border-amber-500/30 rounded-2xl p-4 space-y-2">
              <h3 className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
                <Lightbulb className="w-4 h-4" /> Progressive Hints
              </h3>
              <ol className="list-decimal list-inside space-y-1.5 text-xs text-zinc-200">
                {hints.map((h, i) => (
                  <li key={i}>{h}</li>
                ))}
              </ol>
            </div>
          )}

          {validation && (
            <div className="bg-[#0e1017]/95 border border-zinc-800 rounded-2xl p-4 space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold text-emerald-300 flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4" /> Execution & Validation Status
                </h3>
                <span className="px-2 py-0.5 rounded bg-zinc-900 border border-zinc-700 font-mono text-[10px]">
                  {validation.executionStatus}
                </span>
              </div>
              {validation.message && <p className="text-xs text-zinc-400">{validation.message}</p>}
              {validation.results?.length > 0 && (
                <div className="space-y-1.5">
                  {validation.results.map((r, i) => (
                    <div key={i} className="text-xs font-mono px-2.5 py-1.5 rounded bg-zinc-950 border border-zinc-800 flex justify-between">
                      <span>{r.name}</span>
                      <span className={r.passed ? 'text-emerald-400' : 'text-red-400'}>
                        {r.passed ? 'PASS' : `FAIL (got ${JSON.stringify(r.actual)})`}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {analysis && (
            <div className="bg-[#0e1017]/95 border border-zinc-800 rounded-2xl p-4 space-y-3">
              <h3 className="text-xs font-bold text-blue-300 flex items-center gap-1.5">
                <Bug className="w-4 h-4" /> Structured Code & Complexity Analysis
              </h3>
              <div className="flex flex-wrap gap-2 text-[11px] font-mono">
                <span className="px-2.5 py-1 rounded-lg bg-zinc-900 border border-zinc-700 flex items-center gap-1">
                  <Clock className="w-3 h-3 text-blue-400" /> Time: {analysis.timeComplexity || 'N/A'}
                </span>
                <span className="px-2.5 py-1 rounded-lg bg-zinc-900 border border-zinc-700 flex items-center gap-1">
                  <HardDrive className="w-3 h-3 text-indigo-400" /> Space: {analysis.spaceComplexity || 'N/A'}
                </span>
              </div>
              {analysis.logicalBugs?.length > 0 && (
                <div className="text-xs text-red-300 space-y-1">
                  <div className="font-semibold">Potential Bugs:</div>
                  {analysis.logicalBugs.map((b, i) => (
                    <div key={i}>• {b}</div>
                  ))}
                </div>
              )}
              {analysis.edgeCases?.length > 0 && (
                <div className="text-xs text-zinc-300 space-y-1">
                  <div className="font-semibold text-zinc-400">Edge Cases:</div>
                  {analysis.edgeCases.map((e, i) => (
                    <div key={i}>• {e}</div>
                  ))}
                </div>
              )}
            </div>
          )}

          {swarmOutput && (
            <div className="bg-[#0e1017]/95 border border-blue-500/30 rounded-2xl p-4 space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold text-blue-300 flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4" /> Multi-Agent Swarm Output ({swarmOutput.intent})
                </h3>
                <span className="text-[10px] font-mono text-zinc-400">{swarmOutput.durationMs}ms</span>
              </div>
              <div className="max-h-96 overflow-y-auto pr-1">
                <MarkdownRenderer content={swarmOutput.answer} />
              </div>
            </div>
          )}

          {!hints.length && !validation && !analysis && !swarmOutput && (
            <div className="bg-[#0e1017]/60 border border-dashed border-zinc-800 rounded-2xl p-8 text-center text-xs text-zinc-500">
              Select a problem, choose a language, and run Hints, Static Analysis, Sandbox Validation, or the full 7-node LangGraph Swarm.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
