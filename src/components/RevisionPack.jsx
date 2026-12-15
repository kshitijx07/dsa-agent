import React, { useCallback, useEffect, useState } from 'react';
import { Layers, RefreshCw, Eye, Check, X, Printer, BookOpen } from 'lucide-react';
import { getRevisionPackRequest, submitLearnerReviewRequest } from '../utils/apiClient';
import { CARD_KIND_LABEL, revisionReason, coverageBadge } from '../utils/briefView';

const chip =
  'px-2.5 py-1 rounded-full border text-[11px] font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--primary)]';
const ORIGIN_LABEL = { my_lesson: 'My lesson', my_attempt: 'My attempt', textbook: 'Textbook' };

function Card({ card }) {
  const [shown, setShown] = useState(false);
  return (
    <li className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3 space-y-2 text-xs print:break-inside-avoid">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[10px] font-medium uppercase tracking-wider text-[var(--text-muted)]">{CARD_KIND_LABEL[card.kind]}</span>
        <span className="text-[10px] text-[var(--primary-link)]">
          {ORIGIN_LABEL[card.origin]}
          {card.page ? ` p.${card.page}` : ''}
        </span>
      </div>
      <p className="font-semibold text-[var(--text-primary)]">{card.prompt}</p>
      {card.code && (
        <pre className="p-2.5 rounded-lg bg-[var(--code-bg)] border border-[var(--border-subtle)] text-[11px] font-mono overflow-x-auto whitespace-pre text-[#EEF2F2]">
          {card.code}
        </pre>
      )}
      {card.kind === 'read' || shown ? (
        <p className="leading-relaxed text-[var(--text-primary)] whitespace-pre-wrap">{card.answer}</p>
      ) : (
        <button
          type="button"
          onClick={() => setShown(true)}
          className={`${chip} inline-flex items-center gap-1 bg-[var(--bg-canvas)] border-[var(--border-subtle)] text-[var(--primary-link)] hover:border-[var(--primary)] print:hidden`}
        >
          <Eye className="w-3 h-3" /> Show answer
        </button>
      )}
      {card.kind !== 'read' && <p className="hidden print:block text-[var(--text-primary)]">Answer: {card.answer}</p>}
    </li>
  );
}

/**
 * My Revision Pack: what to revise now, built only from retrieval over the learner's own history. Every card
 * comes from their saved lesson, their own wrong code, or a textbook passage on the topic; nothing is generated.
 */
export default function RevisionPack({ user = null, onOpenAuth = null }) {
  const [pack, setPack] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [rated, setRated] = useState({}); // topic -> 'saving' | 'remembered' | 'forgot' | 'error'

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setPack(await getRevisionPackRequest());
    } catch (err) {
      setError(err.status === 401 ? 'Sign in to see your revision pack.' : err.message || 'Could not build your revision pack.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (user) load();
  }, [user, load]);

  const rate = async (topic, remembered) => {
    setRated((r) => ({ ...r, [topic]: 'saving' }));
    try {
      // SM-2 quality: 5 = remembered easily, 2 = forgot. The next review date moves accordingly.
      await submitLearnerReviewRequest({ topic, quality: remembered ? 5 : 2 });
      setRated((r) => ({ ...r, [topic]: remembered ? 'remembered' : 'forgot' }));
    } catch {
      setRated((r) => ({ ...r, [topic]: 'error' }));
    }
  };

  if (!user) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-10 text-sm text-center space-y-3">
        <p>Your revision pack is built from your own lessons and past mistakes.</p>
        {onOpenAuth && (
          <button type="button" onClick={() => onOpenAuth('login')} className={`${chip} bg-[var(--primary)] border-[var(--primary)] text-[var(--primary-ink)]`}>
            Sign in
          </button>
        )}
      </div>
    );
  }

  const topics = pack?.topics || [];
  return (
    <div className="max-w-4xl mx-auto px-3 sm:px-4 py-6 space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-lg font-semibold flex items-center gap-2 text-[var(--text-primary)]">
            <Layers className="w-5 h-5 text-[var(--primary-link)]" /> My revision pack
          </h1>
          <p className="text-xs text-[var(--text-muted)] max-w-2xl">
            Topics that are due, weak, or that you got wrong recently. Each card comes from your own saved lesson, your own
            wrong code, or a textbook passage on the topic. Nothing here is generated.
          </p>
        </div>
        <div className="flex gap-2 print:hidden">
          <button
            type="button"
            onClick={load}
            disabled={loading}
            className={`${chip} inline-flex items-center gap-1 bg-[var(--bg-elevated)] border-[var(--border-subtle)] text-[var(--text-primary)] hover:border-[var(--primary)]`}
          >
            <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            disabled={topics.length === 0}
            className={`${chip} inline-flex items-center gap-1 bg-[var(--bg-elevated)] border-[var(--border-subtle)] text-[var(--text-primary)] hover:border-[var(--primary)] disabled:opacity-50`}
          >
            <Printer className="w-3 h-3" /> Print
          </button>
        </div>
      </div>

      {error && <p className="text-xs text-rose-600 dark:text-rose-300">{error}</p>}
      {loading && !pack && (
        <p role="status" className="text-xs text-[var(--text-muted)]">
          Searching your lessons, past attempts and the textbook...
        </p>
      )}
      {pack && topics.length === 0 && (
        <p className="surface-card rounded-2xl p-4 text-xs text-[var(--text-muted)]">
          Nothing to revise yet. Solve a problem in the Workspace and run Coach me: topics you get wrong, and the lessons you
          save, come back here.
        </p>
      )}

      {topics.map((t) => {
        const badge = coverageBadge(t.coverage, []);
        const state = rated[t.topic];
        return (
          <section key={t.topic} className="surface-card rounded-2xl p-4 space-y-3 print:break-inside-avoid" aria-label={`Revision: ${t.label}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold capitalize text-[var(--text-primary)]">{t.label}</h2>
              <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                <span className="px-2 py-0.5 rounded-full bg-[var(--primary-soft)] text-[var(--primary-link)]">{revisionReason(t)}</span>
                {badge && (
                  <span
                    className={`px-2 py-0.5 rounded-full inline-flex items-center gap-1 ${
                      badge.tone === 'ok' ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300' : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                    }`}
                  >
                    <BookOpen className="w-3 h-3" /> {badge.label}
                  </span>
                )}
              </div>
            </div>
            {t.cards.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)]">
                No lesson, past attempt or textbook passage on this topic yet. Save a lesson after your next Coach run.
              </p>
            ) : (
              <ol className="grid gap-2 md:grid-cols-2">
                {t.cards.map((c, i) => (
                  <Card key={`${t.topic}-${c.kind}-${i}`} card={c} />
                ))}
              </ol>
            )}
            <div className="flex flex-wrap items-center gap-2 text-xs print:hidden">
              <span className="text-[var(--text-muted)]">How did it go?</span>
              <button
                type="button"
                disabled={state === 'saving'}
                onClick={() => rate(t.topic, true)}
                className={`${chip} inline-flex items-center gap-1 ${state === 'remembered' ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-600 dark:text-emerald-300' : 'bg-[var(--bg-elevated)] border-[var(--border-subtle)] text-[var(--text-primary)]'}`}
              >
                <Check className="w-3 h-3" /> I remembered
              </button>
              <button
                type="button"
                disabled={state === 'saving'}
                onClick={() => rate(t.topic, false)}
                className={`${chip} inline-flex items-center gap-1 ${state === 'forgot' ? 'bg-rose-500/15 border-rose-500/40 text-rose-600 dark:text-rose-300' : 'bg-[var(--bg-elevated)] border-[var(--border-subtle)] text-[var(--text-primary)]'}`}
              >
                <X className="w-3 h-3" /> I forgot
              </button>
              {state === 'remembered' && <span className="text-[var(--text-muted)]">Next review moved further out.</span>}
              {state === 'forgot' && <span className="text-[var(--text-muted)]">You will see this topic again soon.</span>}
              {state === 'error' && <span className="text-rose-600 dark:text-rose-300">Could not save. Try again.</span>}
            </div>
          </section>
        );
      })}
    </div>
  );
}
