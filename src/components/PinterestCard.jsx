import React, { useState } from 'react';
import { Copy, Check, Sparkles, Code2, Zap, Clock, HardDrive } from 'lucide-react';

export default function PinterestCard({ card, onSelectCard, onAnalyzeCode, onAskAboutTopic }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = (e) => {
    e.stopPropagation();
    navigator.clipboard.writeText(card.code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div 
      onClick={() => onSelectCard(card)}
      className="masonry-item group relative bg-[#0e1017]/90 hover:bg-[#121520] border border-zinc-800/90 hover:border-blue-500/50 rounded-2xl p-5 shadow-lg hover:shadow-xl transition-all duration-300 cursor-pointer overflow-hidden flex flex-col justify-between backdrop-blur-md"
    >
      {/* Top Banner Tag */}
      <div>
        <div className="flex items-center justify-between gap-2 mb-3">
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-lg text-[10px] font-mono font-bold tracking-wide bg-blue-500/10 text-blue-400 border border-blue-500/20">
            {card.category}
          </span>
          <span className="text-[10px] font-mono text-zinc-500">
            {card.chunkCount} vector chunks
          </span>
        </div>

        {/* Card Title */}
        <h3 className="text-lg font-bold tracking-tight text-white mb-1.5 group-hover:text-blue-400 transition-colors">
          {card.title}
        </h3>

        {/* Short Description */}
        <p className="text-xs text-zinc-400 leading-relaxed mb-4 line-clamp-3">
          {card.description}
        </p>

        {/* Code Snippet Box */}
        {card.code && (
          <div className="relative mb-4 rounded-xl bg-zinc-950 text-zinc-200 p-3.5 font-mono text-[11px] leading-relaxed overflow-x-auto border border-zinc-800/80 group/code">
            <button
              onClick={handleCopy}
              className="absolute top-2.5 right-2.5 p-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-400 hover:text-white opacity-0 group-hover/code:opacity-100 transition-opacity"
              title="Copy snippet"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-blue-400" /> : <Copy className="w-3.5 h-3.5" />}
            </button>
            <pre className="text-zinc-300 whitespace-pre-wrap">{card.code}</pre>
          </div>
        )}
      </div>

      {/* Complexity Badges & Actions */}
      <div>
        <div className="flex flex-wrap items-center gap-2 mb-4 pt-2 border-t border-zinc-800/80">
          <div className="flex items-center gap-1 text-[11px] font-mono px-2.5 py-1 rounded-lg bg-zinc-900 text-zinc-300 border border-zinc-800">
            <Clock className="w-3 h-3 text-blue-400" />
            <span>Time: <b className="text-blue-400">{card.timeComplexity}</b></span>
          </div>
          <div className="flex items-center gap-1 text-[11px] font-mono px-2.5 py-1 rounded-lg bg-zinc-900 text-zinc-300 border border-zinc-800">
            <HardDrive className="w-3 h-3 text-blue-400" />
            <span>Space: <b className="text-blue-400">{card.spaceComplexity}</b></span>
          </div>
        </div>

        {/* Interactive Action Buttons */}
        <div className="flex items-center justify-between gap-2 pt-1">
          <button
            onClick={(e) => {
              e.stopPropagation();
              onAnalyzeCode(card.code || card.description);
            }}
            className="flex-1 flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl text-[11px] font-bold bg-zinc-900 hover:bg-zinc-800 text-zinc-300 hover:text-white border border-zinc-800 transition-colors"
          >
            <Zap className="w-3 h-3 text-blue-400" />
            <span>Analyze Big-O</span>
          </button>

          <button
            onClick={(e) => {
              e.stopPropagation();
              onAskAboutTopic(`Explain ${card.title} and detailed usage from PDF`);
            }}
            className="flex items-center justify-center p-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white transition-colors shadow-md shadow-blue-600/30"
            title="Ask Swarm about this topic"
          >
            <Sparkles className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Target Corner Bracket Accents */}
      <span className="absolute -top-1 -left-1 text-[9px] font-mono text-blue-500/30 opacity-0 group-hover:opacity-100 transition-opacity">+</span>
      <span className="absolute -bottom-1 -right-1 text-[9px] font-mono text-blue-500/30 opacity-0 group-hover:opacity-100 transition-opacity">+</span>
    </div>
  );
}
