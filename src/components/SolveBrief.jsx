import React, { useEffect, useState } from 'react';
import {
  Compass,
  BookOpen,
  Library,
  AlertTriangle,
  History,
  ListOrdered,
  ArrowRight,
  Wrench,
  RefreshCw,
  FileCode2,
  PenLine,
} from 'lucide-react';
import { sourceLabel, toolLabel } from '../utils/coachView';
import { briefStepLabel, nextRevealCount, templateSourceLabel, pitfallLines, coverageBadge, gapNotePayload } from '../utils/briefView';
import PastMistakeCard from './PastMistakeCard';

const chipBase =
  'px-2 py-0.5 rounded-full border text-[10px] font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--primary)]';
const cardTitle = 'text-[11px] font-medium uppercase tracking-wider text-[var(--text-muted)] flex items-center gap-1';

function SourceChip({ source, open, onToggle }) {
  return (
    <button
      type="button"
      aria-expanded={open}
      onClick={onToggle}
      title={source.heading || source.title}
      className={`${chipBase} ${
        open
          ? 'bg-[var(--primary-soft)] border-[var(--primary)] text-[var(--primary-link)]'
          : source.origin === 'textbook'
            ? 'bg-[var(--bg-elevated)] border-[var(--border-subtle)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
            : 'bg-[var(--primary-soft)] border-[var(--border-subtle)] text-[var(--primary-link)] hover:border-[var(--primary)]'
      }`}
    >
      {sourceLabel(source)}
    </button>
  );
}

/**
 * Stage 1 and 2 of solving a problem: what the textbook and the learner's own library say about it,
 * then a solve path revealed one step at a time. Everything shown here was retrieved; nothing is guessed.
 */
export default function SolveBrief({
  data = null,
  loading = false,
  step = null,
  error = '',
  user = null,
  isCustom = false,
  onBuild = null,
  onOpenAuth = null,
  onOpenProblem = null,
  onUseCode = null,
  onSaveGapNote = null,
}) {
  const [openSource, setOpenSource] = useState(null);
  const [shownSteps, setShownSteps] = useState(1);
  const [openPast, setOpenPast] = useState(null);
  const [gapOpen, setGapOpen] = useState(false);
  const [gapText, setGapText] = useState('');
  const [gapState, setGapState] = useState('idle'); // idle | saving | error
  const brief = data?.brief || null;

  useEffect(() => {
    // A new brief starts again from the first step.
    setShownSteps(1);
    setOpenSource(null);
    setOpenPast(null);
    setGapOpen(false);
    setGapState('idle');
  }, [data?.traceId]);

  if (loading) {
    return (
      <section className="surface-card rounded-2xl p-4 flex items-center gap-2 text-xs text-[var(--text-primary)]" role="status" aria-live="polite">
        <RefreshCw className="w-3.5 h-3.5 animate-spin text-[var(--primary-link)] shrink-0" />
        <span>
          <span className="font-semibold text-[var(--primary-link)]">Problem brief: </span>
          {briefStepLabel(step)}
        </span>
      </section>
    );
  }

  if (!brief) {
    return (
      <section className="surface-card rounded-2xl p-4 flex flex-wrap items-center justify-between gap-2 text-xs" aria-label="Problem brief">
        <span className="text-[var(--text-muted)]">
          {error ||
            (isCustom
              ? 'Write the problem above, then build a brief: the pattern, what your library says, and a solve path.'
              : 'No brief yet for this problem.')}
        </span>
        {onBuild && (
          <button
            type="button"
            onClick={onBuild}
            className="px-3 py-1.5 rounded-full bg-[var(--primary)] text-[var(--primary-ink)] text-xs font-semibold flex items-center gap-1 hover:opacity-90 transition-opacity shrink-0"
          >
            <Compass className="w-3.5 h-3.5" /> {error ? 'Try again' : 'Brief me'}
          </button>
        )}
      </section>
    );
  }

  if (brief.blocked) {
    return (
      <section className="surface-card rounded-2xl p-4 text-xs text-rose-600 dark:text-rose-300" aria-label="Problem brief">
        {brief.blocked}
      </section>
    );
  }

  const trail = data.trail || [];
  const shownSource = brief.sources.find((s) => s.citationId === openSource) || null;
  const own = brief.sources.filter((s) => s.origin !== 'textbook');
  const textbook = brief.sources.filter((s) => s.origin === 'textbook');
  const pitfalls = pitfallLines(brief.pitfalls);
  const steps = brief.planSteps.slice(0, shownSteps);
  const sourceOf = (id) => brief.sources.find((s) => s.citationId === id) || null;
  const toggle = (id) => setOpenSource(openSource === id ? null : id);
  const hasLibrary = own.length > 0 || brief.pastSolutions.length > 0;
  const pastMistakes = brief.pitfalls.pastMistakes || [];
  const badge = coverageBadge(brief.bookCoverage, brief.sources);
  const gapTopics = brief.gapTopics || [];
  const gapPayload = gapNotePayload({ gapTopics, problemTitle: data.problemTitle, text: gapText });
  const saveGap = async () => {
    if (!gapPayload || !onSaveGapNote) return;
    setGapState('saving');
    try {
      await onSaveGapNote(gapPayload);
      setGapText('');
      setGapOpen(false);
      setGapState('idle');
    } catch {
      setGapState('error');
    }
  };

  return (
    <section className="surface-card rounded-2xl p-4 space-y-3" aria-label="Problem brief">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-xs font-semibold text-[var(--primary-link)] flex items-center gap-1.5">
          <Compass className="w-4 h-4" /> Problem brief
        </h3>
        <span className="text-[10px] text-[var(--text-muted)]">
          {brief.narrativeBy === 'model' ? 'Worded by AI; sources from retrieval' : 'Built from retrieved passages (no AI wording)'}
        </span>
      </div>

      <div className="space-y-1">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className={cardTitle}>
            <BookOpen className="w-3.5 h-3.5" /> Pattern
          </h4>
          {badge && (
            <span
              title="Only textbook passages that name this problem's topic are used."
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
        <p className="text-sm font-semibold text-[var(--text-primary)]">{brief.pattern.name}</p>
        <p className="text-xs leading-relaxed text-[var(--text-primary)]">{brief.pattern.why}</p>
        {brief.bookCoverage === 'not_covered' && brief.signedIn && onSaveGapNote && gapTopics.length > 0 && (
          <div className="pt-1 space-y-1.5">
            {!gapOpen ? (
              <button
                type="button"
                onClick={() => setGapOpen(true)}
                className={`${chipBase} inline-flex items-center gap-1 bg-[var(--primary-soft)] border-[var(--primary)] text-[var(--primary-link)] hover:opacity-85`}
              >
                <PenLine className="w-3 h-3" /> Fill the gap: add your note on {gapTopics.map((t) => t.replace(/[-_]+/g, ' ')).join(', ')}
              </button>
            ) : (
              <div className="space-y-1.5">
                <label htmlFor="gap-note" className="block text-[11px] text-[var(--text-muted)]">
                  Write what you know or found about it. It goes into your private library, and this brief is rebuilt with it.
                </label>
                <textarea
                  id="gap-note"
                  value={gapText}
                  onChange={(e) => setGapText(e.target.value)}
                  rows={4}
                  className="w-full rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] p-2 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--primary)]"
                  placeholder="For example: the invariant, when to use it, a pitfall."
                />
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={saveGap}
                    disabled={!gapPayload || gapState === 'saving'}
                    className="px-3 py-1 rounded-full bg-[var(--primary)] text-[var(--primary-ink)] text-[11px] font-semibold disabled:opacity-50"
                  >
                    {gapState === 'saving' ? 'Saving...' : 'Save note and rebuild the brief'}
                  </button>
                  <button type="button" onClick={() => setGapOpen(false)} className="text-[11px] text-[var(--text-muted)] hover:underline">
                    Cancel
                  </button>
                  {!gapPayload && gapText && <span className="text-[10px] text-[var(--text-muted)]">At least 20 characters.</span>}
                  {gapState === 'error' && <span className="text-[10px] text-rose-600 dark:text-rose-300">Could not save. Try again.</span>}
                </div>
              </div>
            )}
          </div>
        )}
        {textbook.length > 0 && (
          <div className="flex flex-wrap gap-1.5 pt-0.5">
            {textbook.map((s) => (
              <SourceChip key={s.citationId} source={s} open={openSource === s.citationId} onToggle={() => toggle(s.citationId)} />
            ))}
          </div>
        )}
      </div>

      <div className="space-y-1.5">
        <h4 className={cardTitle}>
          <Library className="w-3.5 h-3.5" /> From your library
        </h4>
        {!brief.signedIn ? (
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-muted)]">
            <span>Sign in to add your notes, saved lessons, past solutions and repeated mistakes to this brief.</span>
            {onOpenAuth && !user && (
              <button
                type="button"
                onClick={() => onOpenAuth('login')}
                className={`${chipBase} bg-[var(--primary-soft)] border-[var(--primary)] text-[var(--primary-link)]`}
              >
                Sign in
              </button>
            )}
          </div>
        ) : !hasLibrary ? (
          <p className="text-xs text-[var(--text-muted)]">
            Nothing in your library matches this problem yet. Upload notes in Knowledge, or solve it and save the lesson.
          </p>
        ) : (
          <>
            {own.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {own.map((s) => (
                  <SourceChip key={s.citationId} source={s} open={openSource === s.citationId} onToggle={() => toggle(s.citationId)} />
                ))}
              </div>
            )}
            {brief.pastSolutions.map((p) => (
              <div key={p.citationId} className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-[var(--text-primary)] min-w-0">
                    <History className="w-4 h-4 text-[var(--primary-link)] shrink-0" />
                    <span className="min-w-0">
                      <span className="font-semibold">{p.sameProblem ? 'You solved this before: ' : 'You solved something similar: '}</span>
                      {p.title.replace(/^Solved:\s*/, '')}
                    </span>
                  </span>
                  <span className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      aria-expanded={openPast === p.citationId}
                      onClick={() => setOpenPast(openPast === p.citationId ? null : p.citationId)}
                      className={`${chipBase} bg-[var(--bg-canvas)] border-[var(--border-subtle)] text-[var(--primary-link)] hover:border-[var(--primary)]`}
                    >
                      {openPast === p.citationId ? 'Hide' : 'Show'}
                    </button>
                    {onUseCode && (
                      <button
                        type="button"
                        onClick={() => onUseCode(p.snippet)}
                        title="Load this solution into the editor"
                        className={`${chipBase} bg-[var(--bg-canvas)] border-[var(--border-subtle)] text-[var(--primary-link)] hover:border-[var(--primary)]`}
                      >
                        Reuse
                      </button>
                    )}
                  </span>
                </div>
                {openPast === p.citationId && (
                  <pre className="p-2.5 rounded-lg bg-[var(--code-bg)] border border-[var(--border-subtle)] text-[11px] font-mono overflow-x-auto whitespace-pre-wrap break-words text-[#EEF2F2]">
                    {p.snippet}
                  </pre>
                )}
              </div>
            ))}
          </>
        )}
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

      {pitfalls.length > 0 && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0 text-amber-600 dark:text-amber-300" />
          <div className="text-[var(--text-primary)] space-y-0.5">
            <div className="font-semibold">Watch out</div>
            {pitfalls.map((line) => (
              <div key={line}>{line}</div>
            ))}
          </div>
        </div>
      )}
      {pastMistakes.map((m) => (
        <PastMistakeCard key={m.documentId} mistake={m} />
      ))}

      {brief.planSteps.length > 0 && (
        <div className="space-y-1.5">
          <h4 className={cardTitle}>
            <ListOrdered className="w-3.5 h-3.5" /> Solve path ({steps.length}/{brief.planSteps.length})
          </h4>
          <ol className="space-y-1.5">
            {steps.map((s, i) => {
              const src = s.citationId ? sourceOf(s.citationId) : null;
              return (
                <li key={`${i}-${s.text.slice(0, 24)}`} className="flex items-start gap-2 text-xs text-[var(--text-primary)]">
                  <span className="mt-0.5 w-4 h-4 rounded-full bg-[var(--primary-soft)] text-[var(--primary-link)] text-[10px] font-semibold flex items-center justify-center shrink-0">
                    {i + 1}
                  </span>
                  <span className="min-w-0 leading-relaxed">
                    {s.text}
                    {src && (
                      <button
                        type="button"
                        onClick={() => toggle(src.citationId)}
                        className="ml-1.5 text-[10px] font-medium text-[var(--primary-link)] hover:underline"
                      >
                        {sourceLabel(src)}
                      </button>
                    )}
                  </span>
                </li>
              );
            })}
          </ol>
          {shownSteps < brief.planSteps.length && (
            <button
              type="button"
              onClick={() => setShownSteps(nextRevealCount(shownSteps, brief.planSteps.length))}
              className={`${chipBase} bg-[var(--bg-elevated)] border-[var(--border-subtle)] text-[var(--primary-link)] hover:border-[var(--primary)]`}
            >
              Show next step
            </button>
          )}
        </div>
      )}

      {(brief.templates.length > 0 || brief.ladder.length > 0) && (
        <div className="pt-2 border-t border-[var(--border-subtle)] space-y-1.5">
          {brief.templates.length > 0 && onUseCode && (
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <span className="inline-flex items-center gap-1 text-[var(--text-muted)] font-medium">
                <FileCode2 className="w-3 h-3 text-[var(--primary-link)]" /> Start from:
              </span>
              {brief.templates.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => onUseCode(tpl.code)}
                  title={templateSourceLabel(tpl.source)}
                  className="px-2.5 py-0.5 rounded-full bg-[var(--bg-elevated)] hover:border-[var(--primary)] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
                >
                  + {tpl.title}
                </button>
              ))}
            </div>
          )}
          {brief.ladder.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <span className="inline-flex items-center gap-1 text-[var(--text-muted)] font-medium">
                <ArrowRight className="w-3 h-3 text-[var(--primary-link)]" /> Ladder:
              </span>
              {brief.ladder.map((sp) => (
                <button
                  key={sp.problem_key}
                  type="button"
                  onClick={() => onOpenProblem?.(sp.problem_key)}
                  className="px-2.5 py-0.5 rounded-full bg-[var(--bg-elevated)] hover:border-[var(--primary)] border border-[var(--border-subtle)] text-[var(--text-primary)] transition-colors"
                >
                  {sp.title} <span className="text-[var(--primary-link)]">({sp.progression})</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {trail.length > 0 && (
        <details className="text-xs border-t border-[var(--border-subtle)] pt-2">
          <summary className="cursor-pointer font-medium text-[var(--text-muted)] flex items-center gap-1.5">
            <Wrench className="w-3.5 h-3.5" /> How this brief was built ({trail.length} retrieval calls{data.cached ? ', from cache' : ''})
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
