import crypto from 'node:crypto';
import { estimateTokens } from './structureChunker.js';

function stableHash(value) {
  return crypto.createHash('sha256').update(String(value || ''), 'utf8').digest('hex');
}

const BOUNDARY_PATTERNS = {
  javascript: /^(?:export\s+)?(?:async\s+)?(?:function\s+\w+|class\s+\w+|const\s+\w+\s*=\s*(?:async\s*)?\([^)]*\)\s*=>)/,
  python: /^(?:async\s+def\s+\w+|def\s+\w+|class\s+\w+)/,
  java: /^(?:public|private|protected|static|\s)*(?:class|interface|enum|[\w<>\[\]]+\s+\w+\s*\()/,
  cpp: /^(?:template\s*<|class\s+\w+|struct\s+\w+|(?:[\w:*&<>]+\s+)+\w+\s*\([^;]*\)\s*(?:const)?\s*\{?)/,
};

/**
 * Code-aware chunker preserving comments, docstrings, function/class definitions, and logical blocks.
 */
export function chunkCodeDocument({
  documentKey,
  code,
  language = 'javascript',
  title = 'Code Implementation',
  maxTokens = 360,
} = {}) {
  const lines = String(code || '').split(/\r?\n/);
  const boundaryRegex = BOUNDARY_PATTERNS[language] || BOUNDARY_PATTERNS.javascript;

  const blocks = [];
  let currentLines = [];
  let pendingComments = [];

  for (const line of lines) {
    const trimmed = line.trim();
    const isComment =
      trimmed.startsWith('//') ||
      trimmed.startsWith('#') ||
      trimmed.startsWith('/*') ||
      trimmed.startsWith('*') ||
      trimmed.startsWith('"""') ||
      trimmed.startsWith("'''");

    if (isComment && currentLines.length === 0) {
      pendingComments.push(line);
      continue;
    }

    if (boundaryRegex.test(trimmed) && currentLines.length > 0) {
      blocks.push(currentLines.join('\n').trim());
      currentLines = [...pendingComments, line];
      pendingComments = [];
    } else {
      if (pendingComments.length > 0) {
        currentLines.push(...pendingComments);
        pendingComments = [];
      }
      currentLines.push(line);
    }
  }

  if (pendingComments.length > 0) currentLines.push(...pendingComments);
  if (currentLines.length > 0) blocks.push(currentLines.join('\n').trim());

  const parentSectionKey = `code-sec-${stableHash(documentKey).slice(0, 8)}`;
  const parentSections = [
    {
      sectionKey: parentSectionKey,
      heading: title,
      sectionOrder: 0,
      pageStart: 1,
      pageEnd: 1,
      content: String(code || '').slice(0, 6000),
      tokenCount: estimateTokens(code),
      metadata: { language, docType: 'code' },
    },
  ];

  const childChunks = [];
  let acc = [];
  let accTokens = 0;
  let chunkIndex = 0;

  const flush = () => {
    if (acc.length === 0) return;
    const body = acc.join('\n\n');
    const content = `[Code: ${title} | Language: ${language}]\n\`\`\`${language}\n${body}\n\`\`\``;
    childChunks.push({
      chunkKey: `code-${chunkIndex}-${stableHash(`${documentKey}:${chunkIndex}:${body}`).slice(0, 10)}`,
      chunkIndex,
      parentSectionKey,
      chunkType: 'code',
      content,
      contentHash: stableHash(content),
      tokenCount: estimateTokens(content),
      metadata: { language, heading: title, docType: 'code' },
    });
    chunkIndex += 1;
    acc = [];
    accTokens = 0;
  };

  for (const block of blocks.filter(Boolean)) {
    const tok = estimateTokens(block);
    if (accTokens + tok > maxTokens && acc.length > 0) {
      flush();
    }
    acc.push(block);
    accTokens += tok;
  }
  flush();

  return { parentSections, childChunks };
}
