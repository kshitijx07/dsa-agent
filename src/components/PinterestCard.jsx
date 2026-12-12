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
      className="masonry-item group bg-white dark:bg-[#13151b] hover:border-sky-500/40 border border-zinc-200/90 dark:border-zinc-800/90 rounded-2xl p-5 shadow-2xs hover:shadow-md transition-all duration-200 cursor-pointer flex flex-col justify-between"
    >
      <div>
        <div className="flex items-center justify-between gap-2 mb-3">
          <span className="px-2.5 py-0.5 rounded-full text-[10px] font-medium bg-sky-500/10 text-sky-600 dark:text-sky-300 border border-sky-500/20">
            {card.category}
          </span>
          <span className="text-[10px] font-mono text-zinc-400">{card.chunkCount} chunks</span>
        </div>

        <h3 className="text-base font-semibold tracking-tight text-zinc-900 dark:text-white mb-1.5 group-hover:text-sky-600 dark:group-hover:text-sky-400 transition-colors">
          {card.title}
        </h3>

        <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed mb-4 line-clamp-3">
          {card.description}
        </p>

        {card.code && (
          <div className="relative mb-4 rounded-xl bg-slate-900 dark:bg-[#090b10] p-3 font-mono text-[11px] leading-relaxed overflow-x-auto border border-slate-800">
            <button
              type="button"
              onClick={handleCopy}
              className="absolute top-2 right-2 p-1 rounded-md bg-slate-800 text-zinc-400 hover:text-white opacity-0 group-hover:opacity-100 transition-opacity"
              title="Copy"
            >
              {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
            </button>
            <pre className="text-zinc-200 whitespace-pre-wrap">{card.code}</pre>
          </div>
        )}
      </div>

      <div>
        <div className="flex flex-wrap items-center gap-2 mb-3 pt-2.5 border-t border-zinc-100 dark:border-zinc-800/80 text-[11px] font-mono text-zinc-600 dark:text-zinc-400">
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[var(--bg-elevated)]">
            <Clock className="w-3 h-3 text-sky-500" /> {card.timeComplexity}
          </span>
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[var(--bg-elevated)]">
            <HardDrive className="w-3 h-3 text-teal-500" /> {card.spaceComplexity}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onAnalyzeCode?.(card.code || card.description);
            }}
            className="flex-1 flex items-center justify-center gap-1 py-1.5 px-3 rounded-xl text-[11px] font-medium bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-zinc-700 dark:text-zinc-200 transition-colors"
          >
            <Zap className="w-3 h-3 text-sky-500" /> Analyze
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onAskAboutTopic?.(card.title);
            }}
            className="flex-1 flex items-center justify-center gap-1 py-1.5 px-3 rounded-xl text-[11px] font-medium bg-zinc-900 dark:bg-white text-white dark:text-black hover:opacity-90 transition-opacity"
          >
            <Sparkles className="w-3 h-3" /> Ask
          </button>
        </div>
      </div>
    </div>
  );
}
