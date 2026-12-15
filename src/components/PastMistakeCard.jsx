import React, { useState } from 'react';
import { History } from 'lucide-react';
import { pastMistakeLine, fixLine } from '../utils/briefView';

const chip =
  'px-2 py-0.5 rounded-full border text-[10px] font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--primary)] bg-[var(--bg-canvas)] border-[var(--border-subtle)] text-[var(--primary-link)] hover:border-[var(--primary)]';
const pre =
  'p-2.5 rounded-lg bg-[var(--code-bg)] border border-[var(--border-subtle)] text-[11px] font-mono overflow-x-auto whitespace-pre text-[#EEF2F2] min-w-0';

/**
 * Mistake Memory: one of the learner's own earlier attempts that went wrong the same way, found by
 * similarity over their code. Shows what fixed it then, and the old code next to the current one.
 */
export default function PastMistakeCard({ mistake, currentCode = '' }) {
  const [open, setOpen] = useState(false);
  if (!mistake) return null;
  const fixCode = mistake.fix?.origin === 'my_attempt' ? mistake.fix.code : '';
  const right = currentCode ? { title: 'Your code now', code: currentCode } : fixCode ? { title: 'Your later code that passed', code: fixCode } : null;

  return (
    <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs space-y-1.5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <span className="flex items-start gap-1.5 text-[var(--text-primary)] min-w-0">
          <History className="w-4 h-4 mt-0.5 shrink-0 text-amber-600 dark:text-amber-300" />
          <span className="min-w-0 space-y-0.5">
            <span className="block font-semibold">{pastMistakeLine(mistake)}</span>
            <span className="block">{fixLine(mistake.fix)}</span>
          </span>
        </span>
        {mistake.code && (
          <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className={`${chip} shrink-0`}>
            {open ? 'Hide code' : right ? 'Compare code' : 'Show old code'}
          </button>
        )}
      </div>
      {open && (
        <div className={`grid gap-2 ${right ? 'md:grid-cols-2' : ''}`}>
          <figure className="space-y-1 min-w-0">
            <figcaption className="text-[10px] text-[var(--text-muted)]">
              Then: {mistake.problemTitle}
              {mistake.verified ? ' (failed the tests)' : ' (not run)'}
            </figcaption>
            <pre className={pre}>{mistake.code}</pre>
          </figure>
          {right && (
            <figure className="space-y-1 min-w-0">
              <figcaption className="text-[10px] text-[var(--text-muted)]">{right.title}</figcaption>
              <pre className={pre}>{String(right.code).split('\n').slice(0, 16).join('\n')}</pre>
            </figure>
          )}
        </div>
      )}
    </div>
  );
}
