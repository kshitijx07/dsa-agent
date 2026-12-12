import React, { useState } from 'react';
import { Copy, Check, Terminal } from 'lucide-react';

function renderInlineSegments(text) {
  const tokens = [];
  // Match **bold**, `inline code`, or [citation-id]
  const regex = /(\*\*[^*]+\*\*|`[^`]+`|\[[a-zA-Z0-9_.:-]{3,80}\])/g;
  let lastIndex = 0;
  let match;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      tokens.push({ type: 'text', value: text.slice(lastIndex, match.index) });
    }
    const raw = match[0];
    if (raw.startsWith('**') && raw.endsWith('**')) {
      tokens.push({ type: 'bold', value: raw.slice(2, -2) });
    } else if (raw.startsWith('`') && raw.endsWith('`')) {
      tokens.push({ type: 'code', value: raw.slice(1, -1) });
    } else {
      tokens.push({ type: 'citation', value: raw.slice(1, -1) });
    }
    lastIndex = regex.lastIndex;
  }
  if (lastIndex < text.length) {
    tokens.push({ type: 'text', value: text.slice(lastIndex) });
  }

  return tokens.map((tok, i) => {
    if (tok.type === 'bold') {
      return (
        <strong key={i} className="font-semibold text-zinc-950 dark:text-white">
          {tok.value}
        </strong>
      );
    }
    if (tok.type === 'code') {
      return (
        <code
          key={i}
          className="px-1.5 py-0.5 rounded-md bg-zinc-200/75 dark:bg-zinc-800/90 border border-zinc-300/70 dark:border-zinc-700/70 text-sky-700 dark:text-sky-300 font-mono text-[12px]"
        >
          {tok.value}
        </code>
      );
    }
    if (tok.type === 'citation') {
      return (
        <span
          key={i}
          className="inline-flex items-center px-1.5 py-0.5 mx-0.5 rounded bg-sky-500/10 border border-sky-500/25 text-[10px] font-mono text-sky-700 dark:text-sky-300 align-middle"
        >
          [{tok.value}]
        </span>
      );
    }
    return <React.Fragment key={i}>{tok.value}</React.Fragment>;
  });
}

function CodeBlock({ language, code }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    navigator.clipboard?.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  return (
    <div className="my-3 rounded-xl overflow-hidden border border-zinc-200 dark:border-zinc-800 bg-slate-900 dark:bg-[#090b10] shadow-xs">
      <div className="flex items-center justify-between px-3.5 py-1.5 bg-slate-800/90 dark:bg-zinc-900/90 border-b border-slate-700/80 dark:border-zinc-800">
        <span className="inline-flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wider text-zinc-300 dark:text-zinc-400">
          <Terminal className="w-3 h-3 text-sky-400" />
          {language || 'code'}
        </span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1 text-[10px] font-mono text-zinc-300 hover:text-white transition-colors"
        >
          {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <pre className="p-3.5 text-xs font-mono text-emerald-300 overflow-x-auto leading-relaxed">
        <code>{code}</code>
      </pre>
    </div>
  );
}

export default function MarkdownRenderer({ content = '' }) {
  const text = String(content || '');
  const parts = [];
  const fenceRegex = /```([a-zA-Z0-9_+-]*)\n([\s\S]*?)```/g;
  let lastIndex = 0;
  let match;

  while ((match = fenceRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push({ type: 'prose', value: text.slice(lastIndex, match.index) });
    }
    parts.push({ type: 'codeblock', language: match[1], value: match[2].replace(/\n$/, '') });
    lastIndex = fenceRegex.lastIndex;
  }
  if (lastIndex < text.length) {
    parts.push({ type: 'prose', value: text.slice(lastIndex) });
  }

  return (
    <div className="space-y-2 text-sm leading-relaxed text-zinc-700 dark:text-zinc-200">
      {parts.map((part, idx) => {
        if (part.type === 'codeblock') {
          return <CodeBlock key={idx} language={part.language} code={part.value} />;
        }

        const lines = part.value.split('\n');
        return (
          <div key={idx} className="space-y-1.5">
            {lines.map((line, lineIdx) => {
              const trimmed = line.trim();
              if (!trimmed) return <div key={lineIdx} className="h-1" />;

              if (trimmed.startsWith('### ')) {
                return (
                  <h4 key={lineIdx} className="text-sm font-bold text-zinc-900 dark:text-white pt-1.5">
                    {renderInlineSegments(trimmed.slice(4))}
                  </h4>
                );
              }
              if (trimmed.startsWith('## ')) {
                return (
                  <h3 key={lineIdx} className="text-base font-bold text-zinc-900 dark:text-white pt-2">
                    {renderInlineSegments(trimmed.slice(3))}
                  </h3>
                );
              }
              if (trimmed.startsWith('# ')) {
                return (
                  <h2 key={lineIdx} className="text-lg font-bold text-zinc-900 dark:text-white pt-2">
                    {renderInlineSegments(trimmed.slice(2))}
                  </h2>
                );
              }
              if (trimmed.startsWith('> ')) {
                return (
                  <blockquote
                    key={lineIdx}
                    className="pl-3 border-l-2 border-amber-500/70 bg-amber-500/10 py-1 px-2.5 rounded-r-lg text-xs text-amber-800 dark:text-amber-200"
                  >
                    {renderInlineSegments(trimmed.slice(2))}
                  </blockquote>
                );
              }
              if (/^[-*]\s+/.test(trimmed)) {
                return (
                  <div key={lineIdx} className="flex items-start gap-2 pl-2">
                    <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-sky-500 shrink-0" />
                    <span>{renderInlineSegments(trimmed.replace(/^[-*]\s+/, ''))}</span>
                  </div>
                );
              }
              const orderedMatch = trimmed.match(/^(\d+)\.\s+(.*)$/);
              if (orderedMatch) {
                return (
                  <div key={lineIdx} className="flex items-start gap-2 pl-2">
                    <span className="text-xs font-mono text-sky-600 dark:text-sky-400 font-bold mt-0.5 shrink-0">
                      {orderedMatch[1]}.
                    </span>
                    <span>{renderInlineSegments(orderedMatch[2])}</span>
                  </div>
                );
              }
              return <p key={lineIdx}>{renderInlineSegments(line)}</p>;
            })}
          </div>
        );
      })}
    </div>
  );
}
