import React, { useState } from 'react';
import {
  GraduationCap,
  CheckCircle2,
  XCircle,
  CircleDashed,
  Repeat,
  History,
  BookOpen,
  Clock,
  ArrowRight,
  Wrench,
  RefreshCw,
  Check,
  BookmarkPlus,
} from 'lucide-react';
import { stepStates, sourceLabel, verdictTone, bugName, reviewDateLabel, toolLabel } from '../utils/coachView';
import { coverageBadge } from '../utils/briefView';
import PastMistakeCard from './PastMistakeCard';

const TONE = {
  good: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border-emerald-500/40',
  bad: 'bg-rose-500/15 text-rose-600 dark:text-rose-300 border-rose-500/40',
  neutral: 'bg-[var(--bg-elevated)] text-[var(--text-muted)] border-[var(--border-subtle)]',
};
const chipBase =
  'px-2 py-0.5 rounded-full border text-[10px] font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--primary)]';

/** Live list of the coach's steps while it is working. */
export function CoachProgress({ currentStep }) {
  return (
    <div className="surface-card rounded-2xl p-4 space-y-2" role="status" aria-live="polite">
      <h3 className="text-xs font-semibold text-[var(--primary-link)] flex items-center gap-1.5">
        <GraduationCap className="w-4 h-4" /> Coach is working
      </h3>
      <ol className="space-y-1.5">
        {stepStates(currentStep).map((s) => (
          <li
            key={s.step}
            className={`flex items-center gap-2 text-xs ${
              s.state === 'waiting' ? 'text-[var(--text-muted)]' : 'text-[var(--text-primary)]'
            }`}
          >
            {s.state === 'done' ? (
              <Check className="w-3.5 h-3.5 text-[var(--primary-link)] shrink-0" />
            ) : s.state === 'running' ? (
              <RefreshCw className="w-3.5 h-3.5 animate-spin text-[var(--primary-link)] shrink-0" />
            ) : (
              <CircleDashed className="w-3.5 h-3.5 shrink-0" />
            )}
            {s.label}
          </li>
        ))}
      </ol>
    </div>
  );
}

const LESSON_LABEL = {
  idle: 'Save this lesson',
  saving: 'Saving...',
  saved: 'Saved to your library',
  error: 'Could not save. Try again',
};

export default function CoachReport({ data, onOpenProblem = null, onSaveLesson = null, lessonState = 'idle', currentCode = '' }) {
  const [openSource, setOpenSource] = useState(null);
  const [showPast, setShowPast] = useState(false);
  const report = data?.report;
  if (!report) return null;
  const trail = data.trail || [];
  const { verdict } = report;
  const tone = verdictTone(verdict);
  const VerdictIcon = tone === 'good' ? CheckCircle2 : tone === 'bad' ? XCircle : CircleDashed;
  const shownSource = (report.sources || []).find((s) => s.citationId === openSource) || null;
  const reviewWhen = report.nextReview ? reviewDateLabel(report.nextReview.nextReviewAt) : '';
  const badge = coverageBadge(report.bookCoverage, report.sources || []);
  const pastMistakes = report.pastMistakes || [];

  return (
    <section className="surface-card rounded-2xl p-4 space-y-3" aria-label="Coach report">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-xs font-semibold text-[var(--primary-link)] flex items-center gap-1.5">
          <GraduationCap className="w-4 h-4" /> Coach report
        </h3>
        <span className="text-[10px] text-[var(--text-muted)]">
          {report.narrativeBy === 'model' ? 'Advice worded by AI; facts from tools' : 'Built from tool results (no AI wording)'}
        </span>
      </div>

      <div className={`rounded-xl border px-3 py-2 text-xs flex items-start gap-2 ${TONE[tone]}`}>
        <VerdictIcon className="w-4 h-4 mt-0.5 shrink-0" />
        <div className="min-w-0 space-y-1">
          <div className="font-semibold">{verdict.label}</div>
          {verdict.firstFailure && (
            <div className="font-mono text-[11px] break-words text-[var(--text-primary)]">
              <span className="font-semibold">{verdict.firstFailure.name}</span>
              {verdict.firstFailure.expected && <> · expected {verdict.firstFailure.expected}</>}
              {verdict.firstFailure.actual && <> · got {verdict.firstFailure.actual}</>}
              {verdict.firstFailure.error && <div className="opacity-90">{verdict.firstFailure.error}</div>}
            </div>
          )}
        </div>
      </div>

      <p className="text-sm font-semibold text-[var(--text-primary)]">{report.headline}</p>

      <div className="space-y-1">
        <h4 className="text-[11px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
          {verdict.status === 'passed' ? 'What to take away' : "The one idea you're missing"}
        </h4>
        <p className="text-xs leading-relaxed text-[var(--text-primary)] whitespace-pre-wrap">{report.missingIdea}</p>
        <p className="text-xs leading-relaxed text-[var(--text-primary)]">
          <span className="font-semibold text-[var(--primary-link)]">Next step: </span>
          {report.hint}
        </p>
        {onSaveLesson && verdict.status !== 'blocked' && (
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              onClick={onSaveLesson}
              disabled={lessonState === 'saving' || lessonState === 'saved'}
              title="Stores this lesson in your private library. Your next brief and coach run will find it."
              className={`${chipBase} flex items-center gap-1 ${
                lessonState === 'saved'
                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-600 dark:text-emerald-300'
                  : lessonState === 'error'
                    ? 'bg-rose-500/15 border-rose-500/40 text-rose-600 dark:text-rose-300'
                    : 'bg-[var(--primary-soft)] border-[var(--primary)] text-[var(--primary-link)] hover:opacity-85'
              }`}
            >
              {lessonState === 'saved' ? <Check className="w-3 h-3" /> : <BookmarkPlus className="w-3 h-3" />}
              {LESSON_LABEL[lessonState] || LESSON_LABEL.idle}
            </button>
            <span className="text-[10px] text-[var(--text-muted)]">
              {lessonState === 'saved'
                ? 'It will show up as "My lesson" the next time a problem needs this idea.'
                : 'Saved lessons are searched in every later brief and coach run.'}
            </span>
          </div>
        )}
        {data.attemptSaved && (
          <p className="text-[10px] text-[var(--text-muted)]">
            This attempt is kept in your private mistake memory, so a later attempt can be compared with it. You can delete it in Knowledge.
          </p>
        )}
      </div>

      {pastMistakes.length > 0 && (
        <div className="space-y-1.5">
          <h4 className="text-[11px] font-medium uppercase tracking-wider text-[var(--text-muted)] flex items-center gap-1">
            <History className="w-3.5 h-3.5" /> From your mistake memory
          </h4>
          {pastMistakes.map((m) => (
            <PastMistakeCard key={m.documentId} mistake={m} currentCode={currentCode} />
          ))}
        </div>
      )}

      {(report.sources || []).length > 0 && (
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-[11px] font-medium uppercase tracking-wider text-[var(--text-muted)] flex items-center gap-1">
              <BookOpen className="w-3.5 h-3.5" /> Where this comes from
            </h4>
            {badge && (
              <span
                className={`${chipBase} ${
                  badge.tone === 'ok'
                    ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-600 dark:text-emerald-300'
                    : 'bg-amber-500/15 border-amber-500/40 text-amber-700 dark:text-amber-300'
                }`}
              >
                {badge.label}
              </span>
            )}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {report.sources.map((s) => (
              <button
                key={s.citationId}
                type="button"
                aria-expanded={openSource === s.citationId}
                onClick={() => setOpenSource(openSource === s.citationId ? null : s.citationId)}
                title={s.heading || s.title}
                className={`${chipBase} ${
                  openSource === s.citationId
                    ? 'bg-[var(--primary-soft)] border-[var(--primary)] text-[var(--primary-link)]'
                    : s.origin === 'textbook'
                      ? 'bg-[var(--bg-elevated)] border-[var(--border-subtle)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
                      : 'bg-[var(--primary-soft)] border-[var(--border-subtle)] text-[var(--primary-link)] hover:border-[var(--primary)]'
                }`}
              >
                {sourceLabel(s)}
              </button>
            ))}
          </div>
          {shownSource && (
            <div className="rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] p-2.5 text-[11px] space-y-1">
              <div className="font-semibold text-[var(--text-primary)]">
                {shownSource.heading || shownSource.title}
                <span className="ml-1.5 font-mono font-normal text-[var(--text-muted)]">[{shownSource.citationId}]</span>
              </div>
              <p className="text-[var(--text-muted)] whitespace-pre-wrap break-words">{shownSource.snippet}</p>
            </div>
          )}
        </div>
      )}

      {(report.repeatedMistakes || []).length > 0 && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs flex items-start gap-2">
          <Repeat className="w-4 h-4 mt-0.5 shrink-0 text-amber-600 dark:text-amber-300" />
          <div className="text-[var(--text-primary)]">
            <span className="font-semibold">You have made this mistake before: </span>
            {report.repeatedMistakes.map((m) => `${bugName(m.bug)} (${m.timesBefore} time${m.timesBefore === 1 ? '' : 's'})`).join(', ')}
          </div>
        </div>
      )}

      {report.similarPastSolution && (
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-[var(--text-primary)]">
              <History className="w-4 h-4 text-[var(--primary-link)] shrink-0" />
              <span>
                <span className="font-semibold">You solved something similar: </span>
                {report.similarPastSolution.title.replace(/^Solved:\s*/, '')}
              </span>
            </span>
            <button
              type="button"
              aria-expanded={showPast}
              onClick={() => setShowPast(!showPast)}
              className={`${chipBase} bg-[var(--bg-canvas)] border-[var(--border-subtle)] text-[var(--primary-link)] hover:border-[var(--primary)]`}
            >
              {showPast ? 'Hide' : 'Show my solution'}
            </button>
          </div>
          {showPast && (
            <pre className="p-2.5 rounded-lg bg-[var(--code-bg)] text-[#EEF2F2] border border-[var(--border-subtle)] text-[11px] font-mono overflow-x-auto whitespace-pre-wrap break-words">
              {report.similarPastSolution.snippet}
            </pre>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
        {(report.complexity?.time || report.complexity?.space) && (
          <div className="rounded-xl border border-[var(--border-subtle)] px-3 py-2 flex items-center gap-2 text-[var(--text-primary)]">
            <Clock className="w-4 h-4 text-[var(--primary-link)] shrink-0" />
            <span>
              {report.complexity.estimated && <span className="text-[var(--text-muted)]">Rough estimate, not checked: </span>}
              Time <span className="font-mono">{report.complexity.time || '?'}</span> · Space{' '}
              <span className="font-mono">{report.complexity.space || '?'}</span>
            </span>
          </div>
        )}
        {report.nextReview && (
          <div className="rounded-xl border border-[var(--border-subtle)] px-3 py-2 flex items-center gap-2 text-[var(--text-primary)]">
            <Repeat className="w-4 h-4 text-[var(--primary-link)] shrink-0" />
            <span>
              Review <span className="font-semibold">{report.nextReview.topic}</span> {reviewWhen}
            </span>
          </div>
        )}
      </div>

      {report.nextProblem && (
        <button
          type="button"
          onClick={() => onOpenProblem?.(report.nextProblem.problem_key)}
          className="w-full text-left rounded-xl border border-[var(--border-subtle)] hover:border-[var(--primary)] bg-[var(--bg-elevated)] px-3 py-2 text-xs flex items-center justify-between gap-2 transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--primary)]"
        >
          <span className="text-[var(--text-primary)]">
            <span className="font-semibold">Next problem: </span>
            {report.nextProblem.title}
            <span className="text-[var(--text-muted)]">
              {' '}
              ({report.nextProblem.difficulty}
              {report.nextProblem.progression ? `, ${report.nextProblem.progression}` : ''})
            </span>
          </span>
          <ArrowRight className="w-4 h-4 text-[var(--primary-link)] shrink-0" />
        </button>
      )}

      {report.fullSolution && (
        <details className="text-xs">
          <summary className="cursor-pointer font-semibold text-[var(--primary-link)]">Full solution (you asked for it)</summary>
          <pre className="mt-2 p-2.5 rounded-lg bg-[var(--code-bg)] text-[#EEF2F2] border border-[var(--border-subtle)] text-[11px] font-mono overflow-x-auto">
            {report.fullSolution}
          </pre>
        </details>
      )}

      {trail.length > 0 && (
        <details className="text-xs border-t border-[var(--border-subtle)] pt-2">
          <summary className="cursor-pointer font-medium text-[var(--text-muted)] flex items-center gap-1.5">
            <Wrench className="w-3.5 h-3.5" /> How the coach worked ({trail.length} tool calls)
          </summary>
          <ol className="mt-2 space-y-1">
            {trail.map((t, i) => (
              <li key={`${t.tool}-${i}`} className="flex items-start gap-2">
                <span
                  className={`mt-0.5 px-1.5 rounded text-[9px] font-semibold uppercase shrink-0 ${
                    t.status === 'ok' ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300' : 'bg-rose-500/15 text-rose-600 dark:text-rose-300'
                  }`}
                >
                  {t.status}
                </span>
                <span className="min-w-0 text-[var(--text-primary)]">
                  <span className="font-mono">{toolLabel(t.tool)}</span>
                  <span className="text-[var(--text-muted)]">
                    {' '}
                    · {t.durationMs} ms · {t.summary}
                  </span>
                </span>
              </li>
            ))}
          </ol>
        </details>
      )}
    </section>
  );
}
