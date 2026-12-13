import React, { useState } from 'react';
import { Copy, Check, Zap, Clock, HardDrive, Sparkles } from 'lucide-react';

export default function PinterestCard({ card, onSelectCard, onAnalyzeCode, onAskAboutTopic }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = (e) => {
    e.stopPropagation();
    navigator.clipboard.writeText(card.code);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div
      onClick={() => onSelectCard(card)}
      className="masonry-item group surface-card hover:border-[var(--primary)] rounded-2xl p-5 shadow-2xs hover:shadow-md transition-all duration-200 cursor-pointer flex flex-col justify-between"
    >
      <div>
        <div className="flex items-center justify-between gap-2 mb-3">
          <span className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-[var(--accent-red-soft)] dark:bg-[#80C9CB]/20 text-[var(--accent-red-ink)] dark:text-[var(--primary-link)] border border-[var(--accent-red)]/30 dark:border-[#80C9CB]/40">
            {card.category}
          </span>
          <span className="text-[10px] font-mono text-[var(--text-muted)]">{card.chunkCount} chunks</span>
        </div>

        <h3 className="text-base font-semibold tracking-tight text-[var(--text-primary)] mb-1.5">
          {card.title}
        </h3>

        <p className="text-xs text-[var(--text-secondary)] leading-relaxed mb-4 line-clamp-3">
          {card.description}
        </p>

        {card.code && (
          <div className="relative mb-4 rounded-xl bg-[var(--code-bg)] p-3 font-mono text-[11px] leading-relaxed overflow-x-auto border border-[var(--border-subtle)]">
            <button
              type="button"
              onClick={handleCopy}
              className="absolute top-2 right-2 p-1 rounded-md bg-black/30 text-[#B4C0C2] hover:text-white opacity-0 group-hover:opacity-100 transition-opacity"
              title="Copy"
            >
              {copied ? <Check className="w-3 h-3 text-[var(--primary)]" /> : <Copy className="w-3 h-3" />}
            </button>
            <pre className="text-[#EEF2F2] whitespace-pre-wrap">{card.code}</pre>
          </div>
        )}
      </div>

      <div>
        <div className="flex flex-wrap items-center gap-2 mb-3 pt-2.5 border-t border-[var(--border-subtle)] text-[11px] font-mono text-[var(--text-secondary)]">
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[var(--bg-elevated)]">
            <Clock className="w-3 h-3 text-[var(--primary-link)]" /> {card.timeComplexity}
          </span>
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[var(--bg-elevated)]">
            <HardDrive className="w-3 h-3 text-[var(--primary-link)]" /> {card.spaceComplexity}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onAnalyzeCode?.(card.code || card.description);
            }}
            className="flex-1 flex items-center justify-center gap-1 py-1.5 px-3 rounded-xl text-[11px] font-medium bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[var(--text-primary)] border border-[var(--border-subtle)] transition-colors"
          >
            <Zap className="w-3 h-3 text-[var(--primary-link)]" /> Analyze
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onAskAboutTopic?.(card.title);
            }}
            className="flex-1 flex items-center justify-center gap-1 py-1.5 px-3 rounded-xl text-[11px] font-semibold bg-[var(--primary)] text-[var(--primary-ink)] hover:opacity-90 transition-opacity"
          >
            <Sparkles className="w-3 h-3" /> Ask
          </button>
        </div>
      </div>
    </div>
  );
}
