import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Code2,
  Play,
  Lightbulb,
  ShieldCheck,
  Bug,
  Sparkles,
  Clock,
  HardDrive,
  RefreshCw,
  ExternalLink,
  Globe,
  History,
  BookmarkPlus,
  Compass,
  BookOpen,
  Check,
  GraduationCap,
} from 'lucide-react';
import {
  authFetch,
  apiJson,
  saveSubmissionMemoryRequest,
  fetchProblemTemplatesRequest,
  sliceEditorialRequest,
} from '../utils/apiClient';
import { createDraftStore } from '../utils/workspaceDrafts';
import { readChatStream } from '../utils/sseStream';
import MarkdownRenderer from './MarkdownRenderer';
import CoachReport, { CoachProgress } from './CoachReport';
import LivePlatformsModal, { LivePlatformsPanel } from './LivePlatformsModal';
import { PageHolidayTrack } from './Holiday3DScene';

function useIsLargeScreen() {
  const [isLarge, setIsLarge] = useState(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(min-width: 1024px)').matches
      : true
  );

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return undefined;
    const mq = window.matchMedia('(min-width: 1024px)');
    const onChange = (e) => setIsLarge(e.matches);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  return isLarge;
}

const DEFAULT_TEMPLATES = {
  python: `def solve(nums, target):\n    seen = {}\n    for i, x in enumerate(nums):\n        if target - x in seen:\n            return [seen[target - x], i]\n        seen[x] = i\n    return []\n`,
  javascript: `function solve(nums, target) {\n  const seen = new Map();\n  for (let i = 0; i < nums.length; i++) {\n    const comp = target - nums[i];\n    if (seen.has(comp)) return [seen.get(comp), i];\n    seen.set(nums[i], i);\n  }\n  return [];\n}\n`,
  cpp: `#include <bits/stdc++.h>\nusing namespace std;\n\n// The tests call Solution().solve(...) with arguments from each test case.\nclass Solution {\npublic:\n    vector<int> solve(vector<int>& nums, int target) {\n        unordered_map<int, int> seen;\n        for (int i = 0; i < (int)nums.size(); i++) {\n            auto it = seen.find(target - nums[i]);\n            if (it != seen.end()) return {it->second, i};\n            seen[nums[i]] = i;\n        }\n        return {};\n    }\n};\n`,
  java: `import java.util.*;\n\n// The tests call new Solution().solve(...) with arguments from each test case.\nclass Solution {\n    public int[] solve(int[] nums, int target) {\n        Map<Integer, Integer> seen = new HashMap<>();\n        for (int i = 0; i < nums.length; i++) {\n            Integer j = seen.get(target - nums[i]);\n            if (j != null) return new int[] { j, i };\n            seen.put(nums[i], i);\n        }\n        return new int[0];\n    }\n}\n`,
};

export default function ProblemSolverWorkspace({
  initialCode = '',
  initialProblemKey = '',
  user = null,
  onOpenAuth = null,
}) {
  // Editor drafts live in the browser (per user + language) so leaving the tab or switching language keeps work.
  const drafts = useMemo(() => createDraftStore({ userId: user?.id }), [user?.id]);
  const [problems, setProblems] = useState([]);
  const [platformsModalOpen, setPlatformsModalOpen] = useState(false);
  const [platformsCollapsed, setPlatformsCollapsed] = useState(false);
  const isLargeScreen = useIsLargeScreen();
  const [selectedProblemKey, setSelectedProblemKey] = useState(initialProblemKey || 'two-sum');
  const [selectedProblemMeta, setSelectedProblemMeta] = useState(null);
  const [customStatement, setCustomStatement] = useState(
    'Given an array of integers nums and an integer target, return indices of the two numbers such that they add up to target.'
  );
  const [constraintsText, setConstraintsText] = useState('');
  const [language, setLanguage] = useState(() => {
    const saved = drafts.getLanguage();
    return saved && DEFAULT_TEMPLATES[saved] ? saved : 'python';
  });
  const [code, setCode] = useState(() => {
    if (initialCode && drafts.shouldApplySeed(initialCode)) {
      drafts.markSeedApplied(initialCode);
      return initialCode;
    }
    return drafts.load(language) ?? DEFAULT_TEMPLATES[language] ?? '';
  });
  const [hintLevel, setHintLevel] = useState(1);
  const [hints, setHints] = useState([]);
  const [hintCitations, setHintCitations] = useState([]);
  const [similarProblems, setSimilarProblems] = useState([]);
  const [pastSubmissions, setPastSubmissions] = useState([]);
  const [starterTemplates, setStarterTemplates] = useState([]);
  const [saveNotice, setSaveNotice] = useState('');
  const [editorialOpen, setEditorialOpen] = useState(false);
  const [editorialText, setEditorialText] = useState('');
  const [editorialSlice, setEditorialSlice] = useState(null);
  const [analysis, setAnalysis] = useState(null);
  const [validation, setValidation] = useState(null);
  const [swarmOutput, setSwarmOutput] = useState(null);
  const [loadingAction, setLoadingAction] = useState('');
  const [actionError, setActionError] = useState('');
  const [needsAuth, setNeedsAuth] = useState(false);
  const [coachResult, setCoachResult] = useState(null);
  const [coachStep, setCoachStep] = useState(null);
  const [revealSolution, setRevealSolution] = useState(false);

  useEffect(() => {
    // A coach report belongs to one problem.
    setCoachResult(null);
  }, [selectedProblemKey]);

  useEffect(() => {
    // Code sent from the chat is applied once; reopening the tab restores the draft instead.
    if (initialCode && drafts.shouldApplySeed(initialCode)) {
      drafts.markSeedApplied(initialCode);
      setCode(initialCode);
    }
  }, [initialCode, drafts]);

  useEffect(() => {
    drafts.save(language, code);
  }, [drafts, language, code]);

  const handleSelectProblem = useCallback(
    async (key, listOverride = null, langOverride = null) => {
      const targetLang = langOverride || language;
      setSelectedProblemKey(key);
      setHintLevel(1);
      setHints([]);
      setHintCitations([]);
      setValidation(null);
      setEditorialSlice(null);
      setSaveNotice('');
      setActionError('');
      if (!key) {
        setConstraintsText('');
        setSelectedProblemMeta(null);
        setSimilarProblems([]);
        setPastSubmissions([]);
        setStarterTemplates([]);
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
        const detail = await apiJson(
          `/api/v1/problems/${encodeURIComponent(key)}?language=${encodeURIComponent(targetLang)}`
        );
        if (detail?.problem) {
          setSelectedProblemMeta(detail.problem);
          if (detail.problem.statement) setCustomStatement(detail.problem.statement);
          setConstraintsText(detail.problem.constraints_text || '');
        }
        setSimilarProblems(detail?.similarProblems || []);
        setPastSubmissions(detail?.pastSubmissions || []);
        setStarterTemplates(detail?.starterTemplates || []);
      } catch {
        // keep local catalog data if offline
      }
    },
    [problems, language]
  );

  useEffect(() => {
    authFetch('/api/v1/problems?limit=50')
      .then((r) => (r.ok ? r.json() : { problems: [] }))
      .then((d) => {
        if (Array.isArray(d.problems) && d.problems.length > 0) {
          setProblems(d.problems);
          const preferredKey =
            initialProblemKey ||
            (d.problems.some((p) => p.problem_key === 'two-sum') ? 'two-sum' : d.problems[0].problem_key);
          handleSelectProblem(preferredKey, d.problems);
        }
      })
      .catch(() => {});
  }, [initialProblemKey]);

  const handleLanguageChange = async (lang) => {
    drafts.save(language, code); // keep the current language's work
    drafts.setLanguage(lang);
    setLanguage(lang);
    setCode(drafts.load(lang) ?? DEFAULT_TEMPLATES[lang] ?? '');
    try {
      const tplData = await fetchProblemTemplatesRequest({
        problemKey: selectedProblemKey || 'custom',
        language: lang,
        query: customStatement.slice(0, 120),
      });
      setStarterTemplates(tplData.templates || []);
    } catch {
      // non-fatal
    }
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
      setHintCitations(data.citations || []);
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

  // Coach: one agent run over this attempt (tests + diagnosis + your notes, past solutions and history + textbook).
  const handleCoach = async () => {
    setActionError('');
    setNeedsAuth(false);
    if (!user) {
      setActionError('Sign in to use the Coach: it works from your own notes, past solutions and learning history.');
      setNeedsAuth(true);
      return;
    }
    setLoadingAction('coach');
    setCoachResult(null);
    setCoachStep('guard');
    try {
      const res = await authFetch('/api/v1/coach/stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          problemKey: selectedProblemKey || null,
          problemStatement: customStatement,
          code,
          language,
          revealSolution,
        }),
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw Object.assign(new Error(errData.error || `Request failed (${res.status})`), { status: res.status });
      }
      const result = await readChatStream(res.body, {
        onProgress: (evt) => {
          if (evt?.type === 'coach_step' && evt.step) setCoachStep(evt.step);
        },
      });
      if (!result?.report) throw new Error('The coach did not return a report. Please try again.');
      setCoachResult(result);
    } catch (err) {
      handleErr(err);
    } finally {
      setLoadingAction('');
      setCoachStep(null);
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

  const handleSaveSubmissionMemory = async () => {
    setLoadingAction('save');
    setActionError('');
    setSaveNotice('');
    setNeedsAuth(false);
    try {
      await saveSubmissionMemoryRequest({
        problemKey: selectedProblemKey || 'custom',
        title: selectedProblemMeta?.title || selectedProblemKey || 'Custom Solution',
        language,
        code,
        topics: selectedProblemMeta?.topics || [],
        takeaway: analysis?.timeComplexity ? `Complexity ${analysis.timeComplexity}` : '',
      });
      setSaveNotice('Saved to your Past-Submissions RAG memory.');
      setTimeout(() => setSaveNotice(''), 3000);
    } catch (err) {
      handleErr(err);
    } finally {
      setLoadingAction('');
    }
  };

  const handleEditorialSlice = async () => {
    if (!editorialText.trim()) return;
    setLoadingAction('editorial');
    setActionError('');
    try {
      const data = await sliceEditorialRequest({
        problemKey: selectedProblemKey || 'custom',
        code,
        language,
        editorialText,
      });
      setEditorialSlice(data.slice || null);
    } catch (err) {
      handleErr(err);
    } finally {
      setLoadingAction('');
    }
  };

  const handleProblemImported = (importedProblem) => {
    if (!importedProblem?.problem_key) return;
    setProblems((prev) => {
      const exists = prev.some((p) => p.problem_key === importedProblem.problem_key);
      const next = exists
        ? prev.map((p) => (p.problem_key === importedProblem.problem_key ? importedProblem : p))
        : [importedProblem, ...prev];
      handleSelectProblem(importedProblem.problem_key, next);
      return next;
    });
    setSwarmOutput(null);
    setAnalysis(null);
    setHints([]);
    setValidation(null);
  };

  const hasResults = Boolean(
    hints.length || editorialSlice || validation || analysis || swarmOutput || coachResult || loadingAction === 'coach'
  );

  return (
    <>
      <PageHolidayTrack page="workspace" />
      <div className="w-full max-w-[1720px] mx-auto px-3 sm:px-5 lg:px-6 pt-5 sm:pt-8 md:pt-11 pb-12 sm:pb-14 space-y-4 sm:space-y-5 text-[var(--text-primary)] relative z-10">
      <div className="surface-card rounded-2xl px-3.5 sm:px-5 py-3 sm:py-3.5 flex flex-col md:flex-row md:items-center justify-between gap-2.5 sm:gap-3 shadow-2xs">
        <div className="flex flex-wrap items-center gap-2 sm:gap-2.5 text-sm font-semibold min-w-0">
          <Code2 className="w-4 h-4 text-[var(--primary-link)] shrink-0" />
          <span>Workspace</span>
          {selectedProblemMeta?.source_platform && (
            <span className="px-2 py-0.5 rounded-full bg-[var(--accent-red-soft)] dark:bg-[#80C9CB]/20 text-[var(--accent-red-ink)] dark:text-[var(--primary-link)] border border-[var(--accent-red)]/35 dark:border-[#80C9CB]/40 text-[10px] font-mono uppercase shrink-0">
              {selectedProblemMeta.source_platform}
            </span>
          )}
          {selectedProblemMeta?.source_url && (
            <a
              href={selectedProblemMeta.source_url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--primary-link)] hover:underline whitespace-nowrap shrink-0"
            >
              Open problem <ExternalLink className="w-3 h-3" />
            </a>
          )}
        </div>

        <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 min-w-0">
          <select
            value={selectedProblemKey}
            onChange={(e) => handleSelectProblem(e.target.value)}
            aria-label="Select problem"
            className="flex-1 sm:flex-initial min-w-0 w-full sm:w-auto sm:max-w-[230px] md:max-w-[260px] px-3 py-1.5 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs font-medium focus:outline-none truncate"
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
            aria-label="Select programming language"
            className="px-3 py-1.5 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs font-mono focus:outline-none shrink-0"
          >
            <option value="python">Python 3</option>
            <option value="javascript">JavaScript</option>
            <option value="cpp">C++17</option>
            <option value="java">Java 21</option>
          </select>

          <button
            type="button"
            onClick={() => setPlatformsModalOpen(true)}
            className="lg:hidden px-3 py-1.5 rounded-full bg-[var(--primary)] text-[var(--primary-ink)] text-xs font-semibold flex items-center gap-1.5 hover:opacity-90 transition-opacity shrink-0"
          >
            <Globe className="w-3.5 h-3.5" />
            <span className="hidden xs:inline sm:inline">Live Platforms</span>
            <span className="sm:hidden">Platforms</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 items-start">
        <div className={`lg:col-span-7 ${hasResults ? '2xl:col-span-5' : '2xl:col-span-8'} space-y-4 min-w-0`}>
          <div className="surface-card rounded-2xl p-4 space-y-2 shadow-2xs">
            <label className="text-[11px] font-medium uppercase tracking-wider text-[var(--text-muted)]">Problem</label>
            <textarea aria-label="Problem statement"
              rows={3}
              value={customStatement}
              onChange={(e) => setCustomStatement(e.target.value)}
              className="w-full p-3 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--primary)]"
            />
            {constraintsText && (
              <div className="text-[11px] font-mono text-[var(--text-secondary)] pt-0.5">{constraintsText}</div>
            )}

            {similarProblems.length > 0 && (
              <div className="pt-2 border-t border-[var(--border-subtle)] flex flex-wrap items-center gap-1.5">
                <span className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mr-1">
                  <Compass className="w-3 h-3 text-[var(--primary-link)]" /> Similar:
                </span>
                {similarProblems.map((sp) => (
                  <button
                    key={sp.problem_key}
                    type="button"
                    onClick={() => handleSelectProblem(sp.problem_key)}
                    className="px-2.5 py-1 rounded-full bg-[var(--bg-elevated)] hover:border-[var(--primary)] border border-[var(--border-subtle)] text-[11px] text-[var(--text-primary)] transition-colors"
                  >
                    {sp.title} <span className="text-[var(--primary-link)]">({sp.progression})</span>
                  </button>
                ))}
              </div>
            )}

            {pastSubmissions.length > 0 && (
              <div className="pt-2 border-t border-[var(--border-subtle)] space-y-1.5">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)] flex items-center gap-1">
                  <History className="w-3 h-3 text-[var(--primary-link)]" /> Past Solved Pattern Match
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {pastSubmissions.map((sub) => (
                    <button
                      key={sub.citationId || sub.id}
                      type="button"
                      onClick={() => setCode(sub.content)}
                      title="Load past submission into editor"
                      className="px-2.5 py-1 rounded-full bg-[var(--primary-soft)] border border-[var(--primary)]/40 text-[11px] text-[var(--primary-link)] font-medium hover:opacity-85"
                    >
                      Reuse: {sub.title}
                    </button>
                  ))}
                </div>
              </div>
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
              <span className="text-[11px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
                Code ({language})
              </span>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={handleGetHints}
                  disabled={Boolean(loadingAction)}
                  className="px-3 py-1.5 rounded-full bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[var(--text-primary)] border border-[var(--border-subtle)] text-xs font-medium flex items-center gap-1 transition-colors"
                >
                  <Lightbulb className="w-3.5 h-3.5 text-[var(--primary-link)]" />
                  Hint ({Math.min(3, hintLevel)}/3)
                </button>
                <button
                  type="button"
                  onClick={handleAnalyzeCode}
                  disabled={Boolean(loadingAction)}
                  className="px-3 py-1.5 rounded-full bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[var(--text-primary)] border border-[var(--border-subtle)] text-xs font-medium flex items-center gap-1 transition-colors"
                >
                  <Bug className="w-3.5 h-3.5 text-[var(--primary-link)]" />
                  Analyze
                </button>
                <button
                  type="button"
                  onClick={handleValidateSandbox}
                  disabled={Boolean(loadingAction)}
                  className="px-3 py-1.5 rounded-full bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[var(--text-primary)] border border-[var(--border-subtle)] text-xs font-medium flex items-center gap-1 transition-colors"
                >
                  <ShieldCheck className="w-3.5 h-3.5 text-[var(--primary-link)]" />
                  Validate
                </button>
                <button
                  type="button"
                  onClick={handleSaveSubmissionMemory}
                  disabled={Boolean(loadingAction) || !code.trim()}
                  title="Index this solution in private Past-Submissions RAG"
                  className="px-3 py-1.5 rounded-full bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[var(--text-primary)] border border-[var(--border-subtle)] text-xs font-medium flex items-center gap-1 transition-colors"
                >
                  <BookmarkPlus className="w-3.5 h-3.5 text-[var(--primary-link)]" />
                  Save
                </button>
                <button
                  type="button"
                  onClick={() => setEditorialOpen(!editorialOpen)}
                  className={`px-3 py-1.5 rounded-full border text-xs font-medium flex items-center gap-1 transition-colors ${
                    editorialOpen
                      ? 'bg-[var(--primary-soft)] border-[var(--primary)] text-[var(--primary-link)]'
                      : 'bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[var(--text-primary)] border-[var(--border-subtle)]'
                  }`}
                >
                  <BookOpen className="w-3.5 h-3.5 text-[var(--primary-link)]" />
                  Editorial
                </button>
                <button
                  type="button"
                  onClick={handleCoach}
                  disabled={Boolean(loadingAction) || !code.trim()}
                  title="Runs your tests, finds the bug, checks your notes and past solutions, and cites the textbook"
                  className="px-3.5 py-1.5 rounded-full bg-[var(--primary)] text-[var(--primary-ink)] text-xs font-semibold flex items-center gap-1 hover:opacity-90 transition-opacity disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)]"
                >
                  {loadingAction === 'coach' ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <GraduationCap className="w-3.5 h-3.5" />
                  )}
                  Coach me
                </button>
                <button
                  type="button"
                  onClick={handleSolveWithSwarm}
                  disabled={Boolean(loadingAction)}
                  className="px-3.5 py-1.5 rounded-full bg-[var(--primary)] text-[var(--primary-ink)] text-xs font-semibold flex items-center gap-1 hover:opacity-90 transition-opacity"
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

            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px] text-[var(--text-muted)]">
              <span>
                <span className="font-semibold text-[var(--primary-link)]">Coach me</span> runs your tests, finds the bug,
                checks your own notes and past solutions, and cites the textbook.
                {!user && ' Sign in to use it.'}
              </span>
              <span className="flex items-center gap-1.5 shrink-0">
                <input
                  id="coach-reveal-solution"
                  type="checkbox"
                  checked={revealSolution}
                  onChange={(e) => setRevealSolution(e.target.checked)}
                  className="accent-[var(--primary)]"
                />
                <label htmlFor="coach-reveal-solution">Also show the full solution</label>
              </span>
            </div>

            {saveNotice && (
              <div className="text-[11px] text-[var(--primary-link)] flex items-center gap-1 font-medium">
                <Check className="w-3.5 h-3.5" /> {saveNotice}
              </div>
            )}

            {starterTemplates.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <span className="text-[var(--text-muted)] font-medium">Templates:</span>
                {starterTemplates.map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => setCode(tpl.code)}
                    className="px-2.5 py-0.5 rounded-full bg-[var(--bg-elevated)] hover:border-[var(--primary)] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
                  >
                    + {tpl.title}
                  </button>
                ))}
              </div>
            )}

            {editorialOpen && (
              <div className="p-3 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-medium text-[var(--text-secondary)]">
                    Anti-Spoiler Editorial Slice — paste editorial to reveal only your missing step
                  </span>
                  <button
                    type="button"
                    onClick={handleEditorialSlice}
                    disabled={Boolean(loadingAction) || editorialText.trim().length < 10}
                    className="px-3 py-1 rounded-full bg-[var(--primary)] text-[var(--primary-ink)] text-[11px] font-semibold hover:opacity-90 shrink-0"
                  >
                    {loadingAction === 'editorial' ? 'Matching...' : 'Find Missing Step'}
                  </button>
                </div>
                <textarea aria-label="Editorial text"
                  rows={2}
                  value={editorialText}
                  onChange={(e) => setEditorialText(e.target.value)}
                  placeholder="Paste full editorial or tutorial notes here..."
                  className="w-full p-2.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs focus:outline-none focus:border-[var(--primary)]"
                />
              </div>
            )}
            <textarea aria-label="Code editor"
              rows={11}
              value={code}
              onChange={(e) => setCode(e.target.value)}
              spellCheck={false}
              className="w-full min-h-[220px] sm:min-h-[270px] lg:min-h-[320px] 2xl:min-h-[380px] p-3 sm:p-3.5 rounded-xl bg-[var(--code-bg)] border border-[var(--border-subtle)] font-mono text-xs text-[#EEF2F2] focus:outline-none focus:border-[var(--primary)]"
            />
          </div>
        </div>

        <div
          className={`${
            hasResults
              ? 'lg:col-span-5 2xl:col-span-7 grid grid-cols-1 2xl:grid-cols-7'
              : 'hidden lg:grid lg:col-span-5 2xl:col-span-4 grid-cols-1'
          } gap-4 items-start min-w-0`}
        >
          {hasResults && (
            <div className="2xl:col-span-4 space-y-4 min-w-0">
          {loadingAction === 'coach' && <CoachProgress currentStep={coachStep} />}
          {coachResult && <CoachReport data={coachResult} onOpenProblem={(key) => handleSelectProblem(key)} />}
          {hints.length > 0 && (
            <div className="surface-card rounded-2xl p-4 space-y-2 shadow-2xs">
              <h3 className="text-xs font-semibold text-[var(--primary-link)] flex items-center gap-1.5">
                <Lightbulb className="w-4 h-4" /> Hints
              </h3>
              <ol className="list-decimal list-inside space-y-1.5 text-xs text-[var(--text-primary)]">
                {hints.map((h, i) => (
                  <li key={i}>{h}</li>
                ))}
              </ol>
              {hintCitations.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {hintCitations.slice(0, 4).map((c) => (
                    <span
                      key={c.citationId}
                      className="px-2 py-0.5 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[10px] font-mono text-[var(--primary-link)]"
                    >
                      [{c.citationId}]
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}

          {editorialSlice && (
            <div className="surface-card rounded-2xl p-4 space-y-2 shadow-2xs border-[var(--primary)]/60">
              <h3 className="text-xs font-semibold text-[var(--primary-link)] flex items-center gap-1.5">
                <BookOpen className="w-4 h-4" /> Missing Step: {editorialSlice.matchedStepTitle}
              </h3>
              <p className="text-xs text-[var(--text-primary)] leading-relaxed">{editorialSlice.missingLemmaHint}</p>
              {editorialSlice.nextMicroAction && (
                <p className="text-[11px] text-[var(--text-secondary)]">
                  Next check: {editorialSlice.nextMicroAction}
                </p>
              )}
            </div>
          )}

          {validation && (
            <div className="surface-card rounded-2xl p-4 space-y-2 shadow-2xs">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-[var(--primary-link)] flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4" /> Validation
                </h3>
                <span className="px-2 py-0.5 rounded-full bg-[var(--bg-elevated)] font-mono text-[10px]">
                  {validation.executionStatus}
                </span>
              </div>
              {validation.message && <p className="text-xs text-[var(--text-secondary)]">{validation.message}</p>}
              {validation.results?.length > 0 && (
                <div className="space-y-1.5">
                  {validation.results.map((r, i) => (
                    <div
                      key={i}
                      className="text-xs font-mono px-2.5 py-1.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] flex justify-between"
                    >
                      <span>{r.name}</span>
                      <span className={r.passed ? 'text-[var(--primary-link)] font-semibold' : 'text-rose-500'}>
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
              <h3 className="text-xs font-semibold text-[var(--primary-link)] flex items-center gap-1.5">
                <Bug className="w-4 h-4" /> Complexity & Analysis
              </h3>
              <div className="flex flex-wrap gap-2 text-[11px] font-mono">
                <span className="px-2.5 py-1 rounded-full bg-[var(--bg-elevated)] flex items-center gap-1">
                  <Clock className="w-3 h-3 text-[var(--primary-link)]" /> {analysis.timeComplexity || 'N/A'}
                </span>
                <span className="px-2.5 py-1 rounded-full bg-[var(--bg-elevated)] flex items-center gap-1">
                  <HardDrive className="w-3 h-3 text-[var(--primary-link)]" /> {analysis.spaceComplexity || 'N/A'}
                </span>
              </div>
              {analysis.logicalBugs?.length > 0 && (
                <div className="text-xs text-[var(--text-primary)] space-y-1">
                  {analysis.logicalBugs.map((b, i) => (
                    <div key={i}>• {b}</div>
                  ))}
                </div>
              )}
              {analysis.edgeCases?.length > 0 && (
                <div className="text-xs text-[var(--text-secondary)] space-y-1">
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
                <h3 className="text-xs font-semibold text-[var(--primary-link)] flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4" /> Solution
                </h3>
                <span className="text-[10px] font-mono text-[var(--text-muted)]">{swarmOutput.durationMs}ms</span>
              </div>
              <div className="max-h-96 overflow-y-auto pr-1">
                <MarkdownRenderer content={swarmOutput.answer} />
              </div>
            </div>
          )}
            </div>
          )}

          <aside className={`hidden lg:block ${hasResults ? '2xl:col-span-3' : ''} surface-card rounded-2xl p-4 shadow-2xs min-w-0`}>
            <LivePlatformsPanel
              compact
              active={isLargeScreen}
              collapsed={platformsCollapsed}
              onToggleCollapse={() => setPlatformsCollapsed((v) => !v)}
              onProblemImported={handleProblemImported}
            />
          </aside>
        </div>
      </div>

      <LivePlatformsModal
        isOpen={platformsModalOpen}
        onClose={() => setPlatformsModalOpen(false)}
        onProblemImported={handleProblemImported}
      />
      </div>
    </>
  );
}
