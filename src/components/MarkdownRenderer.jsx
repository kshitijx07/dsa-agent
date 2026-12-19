import React, { useState } from 'react';
import { Copy, Check, Terminal } from 'lucide-react';

function renderInlineSegments(text) {
  const tokens = [];
  const regex = /(\*\*[^*]+\*\*|`[^`]+`|\$[^$\n]{1,60}\$|\[[a-zA-Z0-9_.:-]{3,80}\])/g;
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
    } else if (raw.startsWith('$') && raw.endsWith('$')) {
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
        <strong key={i} className="font-semibold text-[var(--text-primary)]">
          {tok.value}
        </strong>
      );
    }
    if (tok.type === 'code') {
      return (
        <code
          key={i}
          className="px-1.5 py-0.5 rounded-md bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--primary-link)] font-mono text-[12px]"
        >
          {tok.value}
        </code>
      );
    }
    if (tok.type === 'citation') {
      return (
        <span
          key={i}
          className="inline-flex items-center px-1.5 py-0.5 mx-0.5 rounded bg-[var(--primary-soft)] border border-[var(--primary)]/45 text-[10px] font-mono text-[var(--primary-link)] align-middle"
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
    <div className="my-3 rounded-xl overflow-hidden border border-[var(--border-subtle)] bg-[var(--code-bg)] shadow-xs">
      <div className="flex items-center justify-between px-3.5 py-1.5 bg-black/20 border-b border-white/10">
        <span className="inline-flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wider text-[#B4C0C2]">
          <Terminal className="w-3 h-3 text-[var(--primary)]" />
          {language || 'code'}
        </span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1 text-[10px] font-mono text-[#B4C0C2] hover:text-white transition-colors"
        >
          {copied ? <Check className="w-3 h-3 text-[var(--primary)]" /> : <Copy className="w-3 h-3" />}
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <pre className="p-3.5 text-xs font-mono text-[#EEF2F2] overflow-x-auto leading-relaxed">
        <code>{code}</code>
      </pre>
    </div>
  );
}

function MarkdownRendererBase({ content = '' }) {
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
    <div className="space-y-2 text-sm leading-relaxed text-[var(--text-primary)]">
      {parts.map((part, idx) => {
        if (part.type === 'codeblock') {
          return <CodeBlock key={idx} language={part.language} code={part.value} />;
        }

        const rawLines = part.value.split('\n');
        const blocks = [];
        for (let i = 0; i < rawLines.length; i++) {
          const line = rawLines[i];
          const trimmed = line.trim();
          const isTableRow = trimmed.startsWith('|') && trimmed.endsWith('|') && trimmed.length > 2;
          if (isTableRow) {
            const tableRows = [];
            while (i < rawLines.length) {
              const tLine = rawLines[i].trim();
              if (!(tLine.startsWith('|') && tLine.endsWith('|') && tLine.length > 2)) break;
              tableRows.push(tLine);
              i += 1;
            }
            i -= 1;
            blocks.push({ type: 'table', rows: tableRows });
          } else {
            blocks.push({ type: 'line', line, trimmed });
          }
        }

        return (
          <div key={idx} className="space-y-1.5">
            {blocks.map((blk, lineIdx) => {
              if (blk.type === 'table') {
                const parsed = blk.rows.map((r) =>
                  r
                    .slice(1, -1)
                    .split('|')
                    .map((cell) => cell.trim())
                );
                const header = parsed[0] || [];
                const hasSep = parsed[1]?.every((c) => /^:?-{2,}:?$/.test(c));
                const body = hasSep ? parsed.slice(2) : parsed.slice(1);
                return (
                  <div
                    key={lineIdx}
                    className="my-2 overflow-x-auto rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]"
                  >
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-[var(--bg-elevated)] border-b border-[var(--border-subtle)]">
                          {header.map((h, hIdx) => (
                            <th key={hIdx} className="px-3 py-2 font-semibold text-[var(--text-primary)]">
                              {renderInlineSegments(h)}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {body.map((row, rIdx) => (
                          <tr key={rIdx} className="border-b last:border-b-0 border-[var(--border-subtle)]">
                            {row.map((cell, cIdx) => (
                              <td key={cIdx} className="px-3 py-2 text-[var(--text-secondary)]">
                                {renderInlineSegments(cell)}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                );
              }

              const { line, trimmed } = blk;
              if (!trimmed) return <div key={lineIdx} className="h-1" />;
              if (/^[-*_]{3,}$/.test(trimmed)) {
                return <hr key={lineIdx} className="border-t border-[var(--border-subtle)] my-2.5" />;
              }

              if (trimmed.startsWith('### ')) {
                return (
                  <h4 key={lineIdx} className="text-sm font-bold text-[var(--text-primary)] pt-1.5">
                    {renderInlineSegments(trimmed.slice(4))}
                  </h4>
                );
              }
              if (trimmed.startsWith('## ')) {
                return (
                  <h3 key={lineIdx} className="text-base font-bold text-[var(--text-primary)] pt-2">
                    {renderInlineSegments(trimmed.slice(3))}
                  </h3>
                );
              }
              if (trimmed.startsWith('# ')) {
                return (
                  <h2 key={lineIdx} className="text-lg font-bold text-[var(--text-primary)] pt-2">
                    {renderInlineSegments(trimmed.slice(2))}
                  </h2>
                );
              }
              if (trimmed.startsWith('> ')) {
                return (
                  <blockquote
                    key={lineIdx}
                    className="pl-3 border-l-2 border-[var(--primary)] bg-[var(--primary-soft)] py-1.5 px-3 rounded-r-lg text-xs text-[var(--text-secondary)]"
                  >
                    {renderInlineSegments(trimmed.slice(2))}
                  </blockquote>
                );
              }
              if (/^[-*]\s+/.test(trimmed)) {
                return (
                  <div key={lineIdx} className="flex items-start gap-2 pl-2">
                    <span className="mt-2 w-1.5 h-1.5 rounded-full bg-[var(--accent-red)] dark:bg-[#80C9CB] shrink-0" />
                    <span>{renderInlineSegments(trimmed.replace(/^[-*]\s+/, ''))}</span>
                  </div>
                );
              }
              const orderedMatch = trimmed.match(/^(\d+)\.\s+(.*)$/);
              if (orderedMatch) {
                return (
                  <div key={lineIdx} className="flex items-start gap-2 pl-2">
                    <span className="text-xs font-mono text-[var(--primary-link)] font-bold mt-0.5 shrink-0">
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

const MarkdownRenderer = React.memo(MarkdownRendererBase);
export default MarkdownRenderer;
