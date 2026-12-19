import React, { useEffect, useState, useCallback } from 'react';
import {
  Briefcase,
  BookMarked,
  Sparkles,
  Lock,
  CheckCircle2,
  Circle,
  Clock,
  Download,
  ExternalLink,
  Code2,
  AlertTriangle,
  ArrowRight,
  Layers,
} from 'lucide-react';
import MarkdownRenderer from './MarkdownRenderer';
import {
  listCompaniesRequest,
  getCompanyDetailRequest,
  updateCompanyProgressRequest,
  listCheatSheetsRequest,
  getCheatSheetRequest,
  runCompanyAdvisorRequest,
  authFetch,
  safeExternalUrl,
} from '../utils/apiClient';

const ROUND_LABELS = {
  online_assessment: 'Online Assessment',
  phone_screen: 'Phone Screen',
  onsite_dsa: 'Onsite DSA',
  system_coding: 'System Coding',
};

export default function CompanyPrepHub({
  user,
  initialCompanySlug = 'google',
  onOpenProblemInWorkspace,
  onUpgradeRequired,
  onGoToPlans,
}) {
  const [subTab, setSubTab] = useState('questions'); // 'questions' | 'sheets' | 'advisor'
  const [companies, setCompanies] = useState([]);
  const [selectedSlug, setSelectedSlug] = useState(initialCompanySlug || 'google');
  const [companyDetail, setCompanyDetail] = useState(null);
  const [roundFilter, setRoundFilter] = useState('');
  const [diffFilter, setDiffFilter] = useState('');
  const [sheets, setSheets] = useState([]);
  const [activeSheet, setActiveSheet] = useState(null);
  const [sheetLoading, setSheetLoading] = useState(false);

  const [advisorGoal, setAdvisorGoal] = useState('');
  const [advisorDays, setAdvisorDays] = useState(7);
  const [advisorLoading, setAdvisorLoading] = useState(false);
  const [advisorResult, setAdvisorResult] = useState(null);
  const [advisorTrail, setAdvisorTrail] = useState([]);
  const [error, setError] = useState('');

  useEffect(() => {
    if (initialCompanySlug) setSelectedSlug(initialCompanySlug);
  }, [initialCompanySlug]);

  const loadCompanies = useCallback(async () => {
    try {
      const res = await listCompaniesRequest();
      setCompanies(res.companies || []);
    } catch (err) {
      setError(err.message || 'Could not load companies.');
    }
  }, []);

  const loadDetail = useCallback(async (slug, round = '', difficulty = '') => {
    try {
      const res = await getCompanyDetailRequest(slug, { round, difficulty });
      setCompanyDetail(res);
      setError('');
    } catch (err) {
      setError(err.message || 'Could not load company details.');
    }
  }, []);

  const loadSheets = useCallback(async () => {
    try {
      const res = await listCheatSheetsRequest();
      setSheets(res.cheatSheets || []);
    } catch (err) {
      setError(err.message || 'Could not load cheat sheets.');
    }
  }, []);

  useEffect(() => {
    loadCompanies();
    loadSheets();
  }, [loadCompanies, loadSheets, user?.effectivePlan]);

  useEffect(() => {
    if (selectedSlug) loadDetail(selectedSlug, roundFilter, diffFilter);
  }, [selectedSlug, roundFilter, diffFilter, loadDetail, user?.effectivePlan]);

  const toggleProgress = async (q) => {
    if (!q.unlocked) {
      onUpgradeRequired?.({
        code: 'UPGRADE_REQUIRED',
        requiredPlan: q.minPlan,
        currentPlan: companyDetail?.userPlan || 'free',
        error: `${q.title} requires the ${q.minPlan.toUpperCase()} plan.`,
      });
      return;
    }
    const nextStatus = q.status === 'solved' ? 'todo' : q.status === 'todo' ? 'in_progress' : 'solved';
    try {
      await updateCompanyProgressRequest(selectedSlug, { problemKey: q.problemKey, status: nextStatus });
      await Promise.all([loadDetail(selectedSlug, roundFilter, diffFilter), loadCompanies()]);
    } catch (err) {
      if (err.data?.code === 'UPGRADE_REQUIRED') onUpgradeRequired?.(err.data);
      else setError(err.message || 'Could not update progress.');
    }
  };

  const openSheet = async (sheet) => {
    if (!sheet.unlocked) {
      onUpgradeRequired?.({
        code: 'UPGRADE_REQUIRED',
        requiredPlan: sheet.minPlan,
        currentPlan: companyDetail?.userPlan || 'free',
        error: `"${sheet.title}" cheat sheet requires the ${sheet.minPlan.toUpperCase()} plan.`,
      });
      return;
    }
    setSheetLoading(true);
    try {
      const res = await getCheatSheetRequest(sheet.slug);
      setActiveSheet(res.cheatSheet);
    } catch (err) {
      if (err.data?.code === 'UPGRADE_REQUIRED') onUpgradeRequired?.(err.data);
      else setError(err.message || 'Could not open cheat sheet.');
    } finally {
      setSheetLoading(false);
    }
  };

  const downloadSheet = async (sheet) => {
    try {
      const res = await authFetch(`/api/v1/cheat-sheets/${encodeURIComponent(sheet.slug)}/download`);
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        if (data.code === 'UPGRADE_REQUIRED') onUpgradeRequired?.(data);
        else setError(data.error || 'Download failed.');
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${sheet.slug}.md`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err.message || 'Download failed.');
    }
  };

  const handleRunAdvisor = async () => {
    setAdvisorLoading(true);
    setError('');
    try {
      const res = await runCompanyAdvisorRequest({
        companySlug: selectedSlug,
        goal: advisorGoal,
        daysAvailable: Number(advisorDays) || 7,
      });
      setAdvisorResult(res.guide);
      setAdvisorTrail(res.trail || []);
    } catch (err) {
      if (err.data?.code === 'QUOTA_EXCEEDED' || err.data?.code === 'UPGRADE_REQUIRED') {
        onUpgradeRequired?.(err.data);
      } else {
        setError(err.message || 'Advisor run failed.');
      }
    } finally {
      setAdvisorLoading(false);
    }
  };

  const comp = companyDetail?.company;

  return (
    <div className="max-w-[1440px] mx-auto px-3 sm:px-5 lg:px-6 py-5 sm:py-6 space-y-5">
      {/* Header & Company Selector */}
      <section className="glass rounded-3xl p-4 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h1 className="text-lg sm:text-xl font-bold text-[var(--text-primary)] flex items-center gap-2">
              <Briefcase className="w-5 h-5 text-[var(--primary-link)]" /> Company Prep Hub
            </h1>
            <p className="text-xs text-[var(--text-secondary)]">
              Company-specific training questions, cheat sheets, readiness tracker &amp; personalized Advisor Agent.
            </p>
          </div>
          <div className="flex items-center gap-1 glass-subtle p-1 rounded-full self-start sm:self-auto">
            {[
              { id: 'questions', label: 'Questions', Icon: Layers },
              { id: 'sheets', label: 'Cheat Sheets', Icon: BookMarked },
              { id: 'advisor', label: 'Advisor Agent', Icon: Sparkles },
            ].map(({ id, label, Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setSubTab(id)}
                className={`px-3 py-1.5 rounded-full text-xs font-medium flex items-center gap-1.5 transition-all whitespace-nowrap ${
                  subTab === id
                    ? 'bg-[var(--primary)] text-[var(--primary-ink)] font-semibold'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" /> {label}
              </button>
            ))}
          </div>
        </div>

        {/* Company pills */}
        <div className="flex gap-2 overflow-x-auto pb-1">
          {companies.map((c) => (
            <button
              key={c.slug}
              type="button"
              onClick={() => setSelectedSlug(c.slug)}
              className={`shrink-0 px-3.5 py-2 rounded-2xl text-xs font-medium transition-all flex items-center gap-2 border ${
                selectedSlug === c.slug
                  ? 'bg-[var(--primary-soft)] border-[var(--primary)] text-[var(--text-primary)] font-semibold'
                  : 'bg-[var(--bg-elevated)] border-transparent text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
              }`}
            >
              <span>{c.name}</span>
              <span className="text-[10px] opacity-80">{c.readinessPct}%</span>
              {!c.unlocked && <Lock className="w-3 h-3 text-[var(--accent-red)]" />}
            </button>
          ))}
        </div>
      </section>

      {error && (
        <div className="rounded-2xl bg-[var(--accent-red-soft)] border border-[var(--accent-red)]/30 px-4 py-3 text-xs text-[var(--accent-red-ink)]">
          {error}
        </div>
      )}

      {/* Company Overview Banner */}
      {comp && (
        <section className="glass rounded-3xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5 max-w-3xl">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-bold text-[var(--text-primary)]">{comp.name} Track</h2>
              <span className="px-2 py-0.5 rounded-full bg-[var(--bg-elevated)] text-[10px] font-semibold uppercase text-[var(--text-secondary)]">
                {comp.minPlan === 'free' ? 'Free Preview' : `${comp.minPlan} tier`}
              </span>
              {!comp.unlocked && (
                <button
                  type="button"
                  onClick={onGoToPlans}
                  className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[var(--primary)] text-[var(--primary-ink)] text-[10px] font-semibold"
                >
                  <Lock className="w-2.5 h-2.5" /> Unlock Track
                </button>
              )}
            </div>
            <p className="text-xs text-[var(--text-secondary)] leading-relaxed">{comp.focusSummary}</p>
            <div className="flex flex-wrap gap-1.5 pt-1">
              {(comp.interviewRounds || []).map((r) => (
                <span key={r} className="px-2 py-0.5 rounded-full bg-[var(--bg-elevated)] text-[10px] text-[var(--text-secondary)]">
                  {r}
                </span>
              ))}
            </div>
          </div>
          <div className="flex items-center gap-4 shrink-0">
            <div className="text-right">
              <div className="text-2xl font-bold text-[var(--primary-link)]">{comp.readinessPct}%</div>
              <div className="text-[11px] text-[var(--text-secondary)]">
                {comp.solvedQuestions} / {comp.totalQuestions} solved
              </div>
            </div>
            <button
              type="button"
              onClick={() => setSubTab('advisor')}
              className="px-3.5 py-2 rounded-full bg-[var(--primary)] text-[var(--primary-ink)] text-xs font-semibold flex items-center gap-1.5 hover:opacity-90"
            >
              <Sparkles className="w-3.5 h-3.5" /> Ask Advisor
            </button>
          </div>
        </section>
      )}

      {/* SUB-TAB 1: Training Questions */}
      {subTab === 'questions' && companyDetail && (
        <section className="glass rounded-3xl p-4 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">
              Training Questions ({companyDetail.questions.length})
            </h3>
            <div className="flex flex-wrap gap-2">
              <select
                aria-label="Filter by round"
                value={roundFilter}
                onChange={(e) => setRoundFilter(e.target.value)}
                className="px-3 py-1.5 rounded-full glass-subtle text-xs text-[var(--text-primary)] bg-transparent outline-none"
              >
                <option value="">All Rounds</option>
                <option value="online_assessment">Online Assessment</option>
                <option value="phone_screen">Phone Screen</option>
                <option value="onsite_dsa">Onsite DSA</option>
                <option value="system_coding">System Coding</option>
              </select>
              <select
                aria-label="Filter by difficulty"
                value={diffFilter}
                onChange={(e) => setDiffFilter(e.target.value)}
                className="px-3 py-1.5 rounded-full glass-subtle text-xs text-[var(--text-primary)] bg-transparent outline-none"
              >
                <option value="">All Difficulties</option>
                <option value="easy">Easy</option>
                <option value="medium">Medium</option>
                <option value="hard">Hard</option>
              </select>
            </div>
          </div>

          <div className="space-y-2.5">
            {companyDetail.questions.map((q) => (
              <div
                key={q.problemKey}
                className={`rounded-2xl p-3.5 sm:p-4 border transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                  q.unlocked ? 'bg-[var(--bg-elevated)] border-[var(--border-subtle)]/60' : 'bg-[var(--bg-elevated)]/60 border-dashed border-[var(--border-subtle)]'
                }`}
              >
                <div className="flex items-start gap-3 min-w-0">
                  <button
                    type="button"
                    onClick={() => toggleProgress(q)}
                    title={q.unlocked ? `Status: ${q.status} (click to cycle)` : 'Upgrade to track'}
                    className="mt-0.5 shrink-0 text-[var(--primary-link)]"
                  >
                    {!q.unlocked ? (
                      <Lock className="w-4 h-4 text-[var(--accent-red)]" />
                    ) : q.status === 'solved' ? (
                      <CheckCircle2 className="w-4 h-4" />
                    ) : q.status === 'in_progress' ? (
                      <Clock className="w-4 h-4 text-[var(--accent-gold)]" />
                    ) : (
                      <Circle className="w-4 h-4 text-[var(--text-muted)]" />
                    )}
                  </button>
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-[var(--text-primary)]">{q.title}</span>
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase ${
                        q.difficulty === 'easy'
                          ? 'bg-[var(--primary-soft)] text-[var(--primary-link)]'
                          : q.difficulty === 'hard'
                            ? 'bg-[var(--accent-red-soft)] text-[var(--accent-red-ink)]'
                            : 'bg-[var(--bg-hover)] text-[var(--text-secondary)]'
                      }`}>
                        {q.difficulty}
                      </span>
                      <span className="text-[10px] text-[var(--text-muted)]">
                        {ROUND_LABELS[q.roundType] || q.roundType} · {(q.priority || '').replace('_', ' ')}
                      </span>
                    </div>
                    <p className="text-xs text-[var(--text-secondary)]">{q.companyNote}</p>
                    <div className="flex flex-wrap gap-1.5">
                      {(q.topics || []).map((t) => (
                        <span key={t} className="px-2 py-0.5 rounded-full bg-[var(--bg-hover)] text-[10px] text-[var(--text-secondary)]">
                          {t}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0 pl-7 sm:pl-0">
                  {q.unlocked ? (
                    <>
                      <button
                        type="button"
                        onClick={() => onOpenProblemInWorkspace?.(q.problemKey)}
                        className="px-3 py-1.5 rounded-full bg-[var(--primary)] text-[var(--primary-ink)] text-xs font-semibold flex items-center gap-1 hover:opacity-90"
                      >
                        <Code2 className="w-3.5 h-3.5" /> Solve
                      </button>
                      {safeExternalUrl(q.sourceUrl) && (
                        <a
                          href={safeExternalUrl(q.sourceUrl)}
                          target="_blank"
                          rel="noreferrer"
                          className="p-1.5 rounded-full glass-subtle text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                          title="Open external problem"
                          aria-label={`Open ${q.title} on external platform`}
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onUpgradeRequired?.({
                        code: 'UPGRADE_REQUIRED',
                        requiredPlan: q.minPlan,
                        currentPlan: companyDetail.userPlan,
                        error: `Unlock ${q.title} and full ${comp.name} training notes with ${q.minPlan.toUpperCase()}.`,
                      })}
                      className="px-3 py-1.5 rounded-full glass-subtle text-xs font-semibold text-[var(--primary-link)] flex items-center gap-1"
                    >
                      <Lock className="w-3 h-3" /> {q.minPlan.toUpperCase()}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* SUB-TAB 2: Cheat Sheets */}
      {subTab === 'sheets' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <section className="lg:col-span-5 glass rounded-3xl p-4 sm:p-5 space-y-3">
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">Curated Cheat Sheets ({sheets.length})</h3>
            <div className="space-y-2">
              {sheets.map((s) => (
                <button
                  key={s.slug}
                  type="button"
                  onClick={() => openSheet(s)}
                  className={`w-full text-left p-3.5 rounded-2xl border transition-colors space-y-1 ${
                    activeSheet?.slug === s.slug
                      ? 'bg-[var(--primary-soft)] border-[var(--primary)]'
                      : 'bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] border-transparent'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
                      {!s.unlocked && <Lock className="w-3 h-3 text-[var(--accent-red)] shrink-0" />}
                      {s.title}
                    </span>
                    <span className="text-[10px] uppercase font-semibold text-[var(--text-muted)] shrink-0">
                      {s.minPlan}
                    </span>
                  </div>
                  <p className="text-[11px] text-[var(--text-secondary)] line-clamp-2">{s.summary}</p>
                  <div className="text-[10px] text-[var(--text-muted)] capitalize">
                    {s.category} · {s.readMinutes} min read
                  </div>
                </button>
              ))}
            </div>
          </section>

          <section className="lg:col-span-7 glass rounded-3xl p-5 space-y-4">
            {sheetLoading ? (
              <p className="text-xs text-[var(--text-secondary)]">Loading cheat sheet…</p>
            ) : !activeSheet ? (
              <div className="py-12 text-center space-y-2">
                <BookMarked className="w-8 h-8 text-[var(--primary-link)] mx-auto opacity-70" />
                <p className="text-sm font-medium text-[var(--text-primary)]">Select a cheat sheet to inspect</p>
                <p className="text-xs text-[var(--text-secondary)]">Pattern templates, complexity tables &amp; company playbooks.</p>
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
                  <div>
                    <h3 className="text-base font-bold text-[var(--text-primary)]">{activeSheet.title}</h3>
                    <p className="text-xs text-[var(--text-secondary)]">{activeSheet.summary}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => downloadSheet(activeSheet)}
                    className="px-3.5 py-1.5 rounded-full bg-[var(--primary)] text-[var(--primary-ink)] text-xs font-semibold flex items-center gap-1.5 hover:opacity-90"
                  >
                    {activeSheet.canDownload ? <Download className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
                    Download .md
                  </button>
                </div>

                {Array.isArray(activeSheet.complexityTable) && activeSheet.complexityTable.length > 0 && (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs border-collapse">
                      <thead>
                        <tr className="border-b border-[var(--border-subtle)] text-left text-[var(--text-muted)]">
                          <th className="py-1.5 pr-3">Pattern</th>
                          <th className="py-1.5 pr-3">Time</th>
                          <th className="py-1.5">Space</th>
                        </tr>
                      </thead>
                      <tbody>
                        {activeSheet.complexityTable.map((row) => (
                          <tr key={row.pattern} className="border-b border-[var(--border-subtle)]/40">
                            <td className="py-1.5 pr-3 font-medium text-[var(--text-primary)]">{row.pattern}</td>
                            <td className="py-1.5 pr-3 font-mono text-[var(--primary-link)]">{row.time}</td>
                            <td className="py-1.5 font-mono text-[var(--text-secondary)]">{row.space}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                <div className="text-sm text-[var(--text-primary)]">
                  <MarkdownRenderer content={activeSheet.contentMd} />
                </div>
              </>
            )}
          </section>
        </div>
      )}

      {/* SUB-TAB 3: Company Preparation Guide Agent */}
      {subTab === 'advisor' && (
        <section className="glass rounded-3xl p-5 sm:p-6 space-y-5">
          <div className="space-y-2">
            <h3 className="text-sm font-semibold text-[var(--text-primary)] flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[var(--primary-link)]" />
              {comp?.name || selectedSlug} Preparation Guide Agent
            </h3>
            <p className="text-xs text-[var(--text-secondary)]">
              Reads your weak topics, past solutions, textbook RAG passages &amp; the {comp?.name || selectedSlug} interview blueprint to build a tailored plan.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
            <input
              type="text"
              aria-label="Optional preparation goal"
              value={advisorGoal}
              onChange={(e) => setAdvisorGoal(e.target.value)}
              placeholder="Optional goal (e.g., 'Onsite in 2 weeks, weak at DP and graphs')"
              className="md:col-span-7 px-4 py-2.5 rounded-2xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] outline-none focus:border-[var(--primary)]"
            />
            <select
              aria-label="Days until interview"
              value={advisorDays}
              onChange={(e) => setAdvisorDays(e.target.value)}
              className="md:col-span-2 px-3 py-2.5 rounded-2xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] outline-none"
            >
              <option value={7}>7 days</option>
              <option value={14}>14 days</option>
              <option value={30}>30 days</option>
            </select>
            <button
              type="button"
              disabled={advisorLoading}
              onClick={handleRunAdvisor}
              className="md:col-span-3 px-4 py-2.5 rounded-2xl bg-[var(--primary)] text-[var(--primary-ink)] text-xs font-semibold flex items-center justify-center gap-1.5 hover:opacity-90 disabled:opacity-60"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {advisorLoading ? 'Building Guide…' : 'Generate Prep Guide'}
            </button>
          </div>

          {advisorResult && (
            <div className="space-y-4 pt-2 border-t border-[var(--border-subtle)]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-base font-bold text-[var(--text-primary)]">{advisorResult.headline}</h4>
                <span className="px-2.5 py-0.5 rounded-full bg-[var(--primary-soft)] text-[var(--primary-link)] text-[10px] font-semibold">
                  {advisorResult.modelLabel} · {advisorResult.narrativeBy}
                </span>
              </div>
              <p className="text-sm text-[var(--text-secondary)] leading-relaxed">{advisorResult.focusAdvice}</p>

              {advisorResult.weakTopicAlerts?.length > 0 && (
                <div className="rounded-2xl bg-[var(--accent-red-soft)] border border-[var(--accent-red)]/30 p-3 flex flex-wrap items-center gap-2 text-xs text-[var(--accent-red-ink)]">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span className="font-semibold">Priority weak topics:</span>
                  {advisorResult.weakTopicAlerts.map((w) => (
                    <span key={w.topic} className="px-2 py-0.5 rounded-full bg-white/40 dark:bg-black/20">
                      {w.topic} ({w.accuracyPct}%)
                    </span>
                  ))}
                </div>
              )}

              {advisorResult.roadmapDays?.length > 0 && (
                <div className="space-y-2.5">
                  <h5 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">Your Roadmap</h5>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {advisorResult.roadmapDays.map((d) => (
                      <div key={d.dayLabel} className="rounded-2xl bg-[var(--bg-elevated)] p-3.5 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-[var(--primary-link)]">{d.dayLabel}</span>
                          {d.citationId && (
                            <span className="text-[10px] text-[var(--text-muted)]">[{d.citationId}]</span>
                          )}
                        </div>
                        <div className="text-xs font-semibold text-[var(--text-primary)]">{d.focus}</div>
                        <p className="text-xs text-[var(--text-secondary)]">{d.action}</p>
                        {d.problemKeys?.length > 0 && (
                          <div className="flex flex-wrap gap-1.5 pt-1">
                            {d.problemKeys.map((pk) => (
                              <button
                                key={pk}
                                type="button"
                                onClick={() => onOpenProblemInWorkspace?.(pk)}
                                className="px-2 py-0.5 rounded-full bg-[var(--primary-soft)] text-[var(--primary-link)] text-[10px] font-semibold hover:opacity-80"
                              >
                                Solve {pk} →
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {advisorResult.mockDrillPrompts?.length > 0 && (
                <div className="rounded-2xl bg-[var(--bg-elevated)] p-4 space-y-2">
                  <h5 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">Elite Mock Drill Prompts</h5>
                  <ul className="space-y-1.5 text-xs text-[var(--text-primary)] list-disc pl-4">
                    {advisorResult.mockDrillPrompts.map((m, i) => (
                      <li key={i}>{m}</li>
                    ))}
                  </ul>
                </div>
              )}

              {advisorResult.upgradeHint && (
                <div className="rounded-2xl bg-[var(--primary-soft)] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <span className="text-xs text-[var(--text-primary)]">{advisorResult.upgradeHint}</span>
                  <button
                    type="button"
                    onClick={onGoToPlans}
                    className="shrink-0 px-3.5 py-1.5 rounded-full bg-[var(--primary)] text-[var(--primary-ink)] text-xs font-semibold flex items-center gap-1"
                  >
                    Upgrade <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {advisorTrail.length > 0 && (
                <div className="flex flex-wrap gap-1.5 text-[10px] text-[var(--text-muted)]">
                  <span>Agent trail:</span>
                  {advisorTrail.map((t, i) => (
                    <span key={i} className="px-2 py-0.5 rounded-full bg-[var(--bg-elevated)]">
                      {t.tool} ({t.status}, {t.durationMs}ms)
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
