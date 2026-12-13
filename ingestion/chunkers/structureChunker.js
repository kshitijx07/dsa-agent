import crypto from 'node:crypto';

export function estimateTokens(text) {
  if (!text) return 0;
  // Approximate BPE tokens (~4 chars/token)
  return Math.ceil(String(text).length / 4);
}

function stableHash(value) {
  return crypto.createHash('sha256').update(String(value || ''), 'utf8').digest('hex');
}

function detectChunkType(block) {
  const trimmed = block.trim();
  if (trimmed.startsWith('```') || /\b(class|function|def|public\s+class|int\s+main|vector<)\b/.test(trimmed)) {
    return 'code';
  }
  if (/\|.*\|.*\n\|[-:\s|]+\|/.test(trimmed) || /\bO\([^)]+\)/.test(trimmed) && /\b(Time|Space|Complexity)\b/i.test(trimmed)) {
    return 'table';
  }
  if (/\b(Algorithm|Procedure|While|For each|Return)\b/.test(trimmed) && /\n\s{2,}/.test(trimmed)) {
    return 'pseudocode';
  }
  return 'prose';
}

function isHeadingLine(line) {
  const trimmed = line.trim();
  if (!trimmed) return false;
  if (/^#{1,4}\s+.{2,100}$/.test(trimmed)) return true;
  if (/^(Chapter|Section|Unit|Module)\s+\d+/i.test(trimmed)) return true;
  if (/^\d+(\.\d+){0,2}\s+[A-Z][A-Za-z0-9\s,&:-]{2,80}$/.test(trimmed)) return true;
  return false;
}

function splitKeepingAtomicBlocks(text) {
  // Keep fenced code blocks together; split remaining paragraphs on double newlines
  const parts = [];
  const codeRegex = /(```[\s\S]*?```)/g;
  let lastIndex = 0;
  let match;

  while ((match = codeRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      const proseSlice = text.slice(lastIndex, match.index);
      parts.push(...proseSlice.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean));
    }
    parts.push(match[1].trim());
    lastIndex = codeRegex.lastIndex;
  }

  if (lastIndex < text.length) {
    parts.push(...text.slice(lastIndex).split(/\n{2,}/).map((p) => p.trim()).filter(Boolean));
  }

  return parts;
}

/**
 * Structure-aware and token-aware chunker creating hierarchical parent sections and child chunks.
 */
export function chunkStructuredDocument({
  documentKey,
  pages = [], // [{ pageNumber, text }]
  rawText = '',
  docType = 'textbook',
  maxChildTokens = 320,
  overlapTokens = 48,
  maxParentTokens = 1400,
} = {}) {
  const normalizedPages =
    Array.isArray(pages) && pages.length > 0
      ? pages
      : [{ pageNumber: 1, text: String(rawText || '') }];

  // Step 1: Group into logical sections by headings
  const sections = [];
  let currentSection = {
    heading: 'Overview',
    pageStart: normalizedPages[0]?.pageNumber ?? 1,
    pageEnd: normalizedPages[0]?.pageNumber ?? 1,
    blocks: [],
  };

  for (const page of normalizedPages) {
    const lines = String(page.text || '').split(/\r?\n/);
    let buffer = [];

    const flushBuffer = () => {
      const joined = buffer.join('\n').trim();
      if (joined) {
        currentSection.blocks.push(...splitKeepingAtomicBlocks(joined));
      }
      buffer = [];
    };

    for (const line of lines) {
      if (isHeadingLine(line)) {
        flushBuffer();
        if (currentSection.blocks.length > 0) {
          sections.push(currentSection);
        }
        currentSection = {
          heading: line.replace(/^#+\s*/, '').trim(),
          pageStart: page.pageNumber,
          pageEnd: page.pageNumber,
          blocks: [],
        };
      } else {
        buffer.push(line);
      }
    }
    flushBuffer();
    currentSection.pageEnd = page.pageNumber;
  }

  if (currentSection.blocks.length > 0) {
    sections.push(currentSection);
  }

  // Fallback if empty
  if (sections.length === 0 && rawText.trim()) {
    sections.push({
      heading: 'Document Content',
      pageStart: 1,
      pageEnd: 1,
      blocks: splitKeepingAtomicBlocks(rawText),
    });
  }

  // Step 2: Emit parent_sections (splitting oversized sections) and child chunks
  const parentSections = [];
  const childChunks = [];
  let globalChunkIdx = 0;

  sections.forEach((sec, secIdx) => {
    const fullSecText = `${sec.heading}\n\n${sec.blocks.join('\n\n')}`.trim();
    const sectionKey = `sec-${secIdx}-${stableHash(`${documentKey}:${sec.heading}:${secIdx}`).slice(0, 8)}`;

    // Cap parent section content cleanly at maxParentTokens * 4 chars
    const parentContent =
      estimateTokens(fullSecText) > maxParentTokens
        ? fullSecText.slice(0, maxParentTokens * 4)
        : fullSecText;

    parentSections.push({
      sectionKey,
      heading: sec.heading,
      sectionOrder: secIdx,
      pageStart: sec.pageStart,
      pageEnd: sec.pageEnd,
      content: parentContent,
      tokenCount: estimateTokens(parentContent),
      metadata: { docType },
    });

    // Build token-bounded child chunks within this section
    let currentBlocks = [];
    let currentTokens = 0;

    const emitChild = () => {
      if (currentBlocks.length === 0) return;
      const body = currentBlocks.join('\n\n').trim();
      const content = `[Section: ${sec.heading}]\n${body}`;
      const chunkKey = `chk-${globalChunkIdx}-${stableHash(`${documentKey}:${sectionKey}:${globalChunkIdx}:${body}`).slice(0, 10)}`;

      childChunks.push({
        chunkKey,
        chunkIndex: globalChunkIdx,
        parentSectionKey: sectionKey,
        chunkType: detectChunkType(body),
        content,
        contentHash: stableHash(content),
        tokenCount: estimateTokens(content),
        metadata: {
          heading: sec.heading,
          pageStart: sec.pageStart,
          pageEnd: sec.pageEnd,
          docType,
        },
      });
      globalChunkIdx += 1;
    };

    for (const block of sec.blocks) {
      const blockTokens = estimateTokens(block);

      // If single block exceeds maxChildTokens, split by sentences/lines cleanly
      if (blockTokens > maxChildTokens && !block.startsWith('```')) {
        emitChild();
        currentBlocks = [];
        currentTokens = 0;

        const sentences = block.split(/(?<=[.!?])\s+/);
        let subBuf = [];
        let subTokens = 0;
        for (const s of sentences) {
          const sTok = estimateTokens(s);
          if (subTokens + sTok > maxChildTokens && subBuf.length > 0) {
            currentBlocks = [subBuf.join(' ')];
            emitChild();
            subBuf = [s];
            subTokens = sTok;
          } else {
            subBuf.push(s);
            subTokens += sTok;
          }
        }
        if (subBuf.length > 0) {
          currentBlocks = [subBuf.join(' ')];
          currentTokens = subTokens;
        }
        continue;
      }

      if (currentTokens + blockTokens > maxChildTokens && currentBlocks.length > 0) {
        emitChild();
        // Keep trailing overlap block if within overlapTokens
        const lastBlock = currentBlocks[currentBlocks.length - 1];
        if (estimateTokens(lastBlock) <= overlapTokens) {
          currentBlocks = [lastBlock, block];
          currentTokens = estimateTokens(lastBlock) + blockTokens;
        } else {
          currentBlocks = [block];
          currentTokens = blockTokens;
        }
      } else {
        currentBlocks.push(block);
        currentTokens += blockTokens;
      }
    }

    emitChild();
  });

  return { parentSections, childChunks };
}
