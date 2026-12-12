import React, { useState, useEffect, useCallback } from 'react';
import { Code2, Play, Lightbulb, ShieldCheck, Bug, Sparkles, Clock, HardDrive, RefreshCw, ExternalLink } from 'lucide-react';
import { authFetch, apiJson } from '../utils/apiClient';
import MarkdownRenderer from './MarkdownRenderer';

const DEFAULT_TEMPLATES = {
  python: `def solve(nums, target):\n    seen = {}\n    for i, x in enumerate(nums):\n        if target - x in seen:\n            return [seen[target - x], i]\n        seen[x] = i\n    return []\n`,
  javascript: `function solve(nums, target) {\n  const seen = new Map();\n  for (let i = 0; i < nums.length; i++) {\n    const comp = target - nums[i];\n    if (seen.has(comp)) return [seen.get(comp), i];\n    seen.set(nums[i], i);\n  }\n  return [];\n}\n`,
  cpp: `#include <bits/stdc++.h>\nusing namespace std;\nint main() {\n    // Write C++17 solution\n    return 0;\n}\n`,
  java: `public class Main {\n    public static void main(String[] args) {\n        // Write Java 21 solution\n    }\n}\n`,
};

export default function ProblemSolverWorkspace({
  initialCode = '',
  initialProblemKey = '',
  user = null,
  onOpenAuth = null,
}) {
  const [problems, setProblems] = useState([]);
  const [selectedProblemKey, setSelectedProblemKey] = useState(initialProblemKey || 'two-sum');
  const [selectedProblemMeta, setSelectedProblemMeta] = useState(null);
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

  const handleSelectProblem = useCallback(
    async (key, listOverride = null) => {
      setSelectedProblemKey(key);
      setHintLevel(1);
      setHints([]);
      setValidation(null);
      setActionError('');
      if (!key) {
        setConstraintsText('');
        setSelectedProblemMeta(null);
        return;
      }
      const sourceList = listOverride || problems;
      const found = sourceList.find((p) => p.problem_key === key);
      if (found) {
        setCustomStatement(found.statement);
        setConstraintsText(found.constraints_text || '');
        setSelectedProblemMeta(found);
      }
      try {
        const detail = await apiJson(`/api/v1/problems/${encodeURIComponent(key)}`);
        if (detail?.problem) {
          setSelectedProblemMeta(detail.problem);
          if (detail.problem.statement) setCustomStatement(detail.problem.statement);
          setConstraintsText(detail.problem.constraints_text || '');
        }
      } catch {
        // keep local catalog data if offline
      }
    },
    [problems]
  );

  useEffect(() => {
    authFetch('/api/v1/problems?limit=50')
      .then((r) => (r.ok ? r.json() : { problems: [] }))
      .then((d) => {
        if (Array.isArray(d.problems) && d.problems.length > 0) {
          setProblems(d.problems);
          const preferredKey = initialProblemKey || d.problems[0].problem_key;
          handleSelectProblem(preferredKey, d.problems);
        }
      })
      .catch(() => {});
  }, [initialProblemKey]);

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
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-5 text-zinc-900 dark:text-zinc-100">
      <div className="surface-card rounded-2xl px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-2xs">
        <div className="flex flex-wrap items-center gap-2.5 text-sm font-semibold">
          <Code2 className="w-4 h-4 text-sky-500" />
          <span>Workspace</span>
          {selectedProblemMeta?.source_platform && (
            <span className="px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-[10px] font-mono uppercase">
              {selectedProblemMeta.source_platform}
            </span>
          )}
          {selectedProblemMeta?.source_url && (
            <a
              href={selectedProblemMeta.source_url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-[11px] font-normal text-sky-600 dark:text-sky-400 hover:underline"
            >
              Open problem <ExternalLink className="w-3 h-3" />
            </a>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedProblemKey}
            onChange={(e) => handleSelectProblem(e.target.value)}
            className="px-3 py-1.5 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs font-medium focus:outline-none"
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
            <option value="">Custom problem</option>
          </select>

          <select
            value={language}
            onChange={(e) => handleLanguageChange(e.target.value)}
            className="px-3 py-1.5 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs font-mono focus:outline-none"
          >
            <option value="python">Python 3</option>
            <option value="javascript">JavaScript</option>
            <option value="cpp">C++17</option>
            <option value="java">Java 21</option>
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-6 space-y-4">
          <div className="surface-card rounded-2xl p-4 space-y-2 shadow-2xs">
            <label className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">Problem</label>
            <textarea
              rows={3}
              value={customStatement}
              onChange={(e) => setCustomStatement(e.target.value)}
              className="w-full p-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs focus:outline-none focus:border-sky-500"
            />
            {constraintsText && (
              <div className="text-[11px] font-mono text-zinc-500 pt-0.5">{constraintsText}</div>
            )}
          </div>

          {actionError && (
            <div className="p-3 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-600 dark:text-rose-300 flex items-center justify-between gap-2">
              <span>{actionError}</span>
              {needsAuth && onOpenAuth && (
                <button
                  type="button"
                  onClick={() => onOpenAuth('login')}
                  className="px-2.5 py-1 rounded-full bg-rose-600 text-white font-semibold hover:bg-rose-500 shrink-0"
                >
                  Sign in
                </button>
              )}
            </div>
          )}

          <div className="surface-card rounded-2xl p-4 space-y-3 shadow-2xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                Code ({language})
              </span>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={handleGetHints}
                  disabled={Boolean(loadingAction)}
                  className="px-3 py-1.5 rounded-full bg-amber-500/10 text-amber-600 dark:text-amber-300 border border-amber-500/25 text-xs font-medium flex items-center gap-1 hover:bg-amber-500/20"
                >
                  <Lightbulb className="w-3.5 h-3.5" />
                  Hint ({Math.min(3, hintLevel)}/3)
                </button>
                <button
                  type="button"
                  onClick={handleAnalyzeCode}
                  disabled={Boolean(loadingAction)}
                  className="px-3 py-1.5 rounded-full bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-xs font-medium flex items-center gap-1"
                >
                  <Bug className="w-3.5 h-3.5 text-sky-500" />
                  Analyze
                </button>
                <button
                  type="button"
                  onClick={handleValidateSandbox}
                  disabled={Boolean(loadingAction)}
                  className="px-3 py-1.5 rounded-full bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25 text-xs font-medium flex items-center gap-1 hover:bg-emerald-500/20"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Validate
                </button>
                <button
                  type="button"
                  onClick={handleSolveWithSwarm}
                  disabled={Boolean(loadingAction)}
                  className="px-3.5 py-1.5 rounded-full bg-zinc-900 dark:bg-white text-white dark:text-black text-xs font-semibold flex items-center gap-1 hover:opacity-90"
                >
                  {loadingAction === 'solve' ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Play className="w-3.5 h-3.5" />
                  )}
                  Solve
                </button>
              </div>
            </div>
            <textarea
              rows={13}
              value={code}
              onChange={(e) => setCode(e.target.value)}
              spellCheck={false}
              className="w-full p-3.5 rounded-xl bg-slate-900 dark:bg-[#090b10] border border-slate-800 font-mono text-xs text-emerald-300 focus:outline-none focus:border-sky-500"
            />
          </div>
        </div>

        <div className="lg:col-span-6 space-y-4">
          {hints.length > 0 && (
            <div className="rounded-2xl bg-amber-500/10 border border-amber-500/25 p-4 space-y-2">
              <h3 className="text-xs font-semibold text-amber-700 dark:text-amber-300 flex items-center gap-1.5">
                <Lightbulb className="w-4 h-4" /> Hints
              </h3>
              <ol className="list-decimal list-inside space-y-1.5 text-xs text-zinc-700 dark:text-zinc-200">
                {hints.map((h, i) => (
                  <li key={i}>{h}</li>
                ))}
              </ol>
            </div>
          )}

          {validation && (
            <div className="surface-card rounded-2xl p-4 space-y-2 shadow-2xs">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4" /> Validation
                </h3>
                <span className="px-2 py-0.5 rounded-full bg-[var(--bg-elevated)] font-mono text-[10px]">
                  {validation.executionStatus}
                </span>
              </div>
              {validation.message && <p className="text-xs text-zinc-500 dark:text-zinc-400">{validation.message}</p>}
              {validation.results?.length > 0 && (
                <div className="space-y-1.5">
                  {validation.results.map((r, i) => (
                    <div
                      key={i}
                      className="text-xs font-mono px-2.5 py-1.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] flex justify-between"
                    >
                      <span>{r.name}</span>
                      <span className={r.passed ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-500'}>
                        {r.passed ? 'PASS' : `FAIL (${JSON.stringify(r.actual)})`}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {analysis && (
            <div className="surface-card rounded-2xl p-4 space-y-3 shadow-2xs">
              <h3 className="text-xs font-semibold text-sky-600 dark:text-sky-300 flex items-center gap-1.5">
                <Bug className="w-4 h-4" /> Complexity & Analysis
              </h3>
              <div className="flex flex-wrap gap-2 text-[11px] font-mono">
                <span className="px-2.5 py-1 rounded-full bg-[var(--bg-elevated)] flex items-center gap-1">
                  <Clock className="w-3 h-3 text-sky-500" /> {analysis.timeComplexity || 'N/A'}
                </span>
                <span className="px-2.5 py-1 rounded-full bg-[var(--bg-elevated)] flex items-center gap-1">
                  <HardDrive className="w-3 h-3 text-teal-500" /> {analysis.spaceComplexity || 'N/A'}
                </span>
              </div>
              {analysis.logicalBugs?.length > 0 && (
                <div className="text-xs text-rose-600 dark:text-rose-300 space-y-1">
                  {analysis.logicalBugs.map((b, i) => (
                    <div key={i}>• {b}</div>
                  ))}
                </div>
              )}
              {analysis.edgeCases?.length > 0 && (
                <div className="text-xs text-zinc-600 dark:text-zinc-300 space-y-1">
                  {analysis.edgeCases.map((e, i) => (
                    <div key={i}>• {e}</div>
                  ))}
                </div>
              )}
            </div>
          )}

          {swarmOutput && (
            <div className="surface-card rounded-2xl p-4 space-y-2 shadow-2xs">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-sky-600 dark:text-sky-300 flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4" /> Solution
                </h3>
                <span className="text-[10px] font-mono text-zinc-400">{swarmOutput.durationMs}ms</span>
              </div>
              <div className="max-h-96 overflow-y-auto pr-1">
                <MarkdownRenderer content={swarmOutput.answer} />
              </div>
            </div>
          )}

          {!hints.length && !validation && !analysis && !swarmOutput && (
            <div className="rounded-2xl border border-dashed border-[var(--border-subtle)] p-10 text-center text-xs text-zinc-400">
              Select an action (`Hint`, `Analyze`, `Validate`, or `Solve`) to inspect results.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
