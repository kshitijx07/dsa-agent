import React from 'react';
import { Lock, Sparkles, X, ArrowRight } from 'lucide-react';

export default function UpgradeModal({ info, onClose, onGoToPlans }) {
  if (!info) return null;
  const required = String(info.requiredPlan || 'pro').toUpperCase();
  const current = String(info.currentPlan || 'free').toUpperCase();

  return (
    <div
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Upgrade plan"
    >
      <div
        className="max-w-md w-full rounded-3xl glass-strong p-6 space-y-4 shadow-2xl border border-[var(--glass-border)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-[var(--primary-soft)] flex items-center justify-center text-[var(--primary-link)]">
              <Lock className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-[var(--text-primary)]">
                {info.code === 'QUOTA_EXCEEDED' ? 'Daily Limit Reached' : `Unlock with ${required}`}
              </h3>
              <p className="text-xs text-[var(--text-secondary)]">
                Current plan: <span className="font-semibold">{current}</span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="p-1.5 rounded-full hover:bg-[var(--bg-hover)] text-[var(--text-secondary)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-sm text-[var(--text-primary)] leading-relaxed">
          {info.error || `This feature requires the ${required} plan or higher.`}
        </p>

        {typeof info.limit === 'number' && typeof info.used === 'number' && (
          <div className="rounded-2xl bg-[var(--bg-elevated)] p-3 space-y-1.5">
            <div className="flex justify-between text-xs text-[var(--text-secondary)]">
              <span>Usage</span>
              <span className="font-semibold text-[var(--text-primary)]">
                {info.used} / {info.limit}
              </span>
            </div>
            <div className="h-2 rounded-full bg-[var(--bg-hover)] overflow-hidden">
              <div className="h-full rounded-full bg-[var(--accent-red)]" style={{ width: '100%' }} />
            </div>
          </div>
        )}

        <div className="rounded-2xl bg-[var(--primary-soft)] p-3 flex items-center gap-2.5 text-xs text-[var(--text-primary)]">
          <Sparkles className="w-4 h-4 text-[var(--primary-link)] shrink-0" />
          <span>
            Upgrade to <strong>{required}</strong> for larger AI models, higher chat &amp; image limits, full company tracks, cheat sheets, and the Prep Advisor agent.
          </span>
        </div>

        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-full glass-subtle text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          >
            Maybe later
          </button>
          <button
            type="button"
            onClick={() => {
              onClose();
              onGoToPlans?.();
            }}
            className="px-4 py-2 rounded-full bg-[var(--primary)] text-[var(--primary-ink)] text-xs font-semibold flex items-center gap-1.5 hover:opacity-90"
          >
            View Plans <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
