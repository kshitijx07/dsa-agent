import config from '../config/index.js';
import { sanitizeText } from '../backend/middleware/sanitizer.js';

const INJECTION_PATTERNS = [
  /ignore\s+(all\s+)?previous\s+instructions/gi,
  /system\s*:\s*override/gi,
  /you\s+are\s+now\s+(in\s+)?developer\s+mode/gi,
  /reveal\s+(your\s+)?(system\s+prompt|api\s+key|secrets)/gi,
];

export function neutralizePromptInjection(raw) {
  let cleaned = sanitizeText(String(raw || ''));
  for (const pattern of INJECTION_PATTERNS) {
    cleaned = cleaned.replace(pattern, '[NEUTRALIZED_DIRECTIVE]');
  }
  return cleaned;
}

// Anything that looks like one of our wrapper tags (any case or spacing) inside untrusted text.
const WRAPPER_TAG = /<(\s*\/?\s*)(untrusted_)/gi;

export function wrapUntrustedBlock(label, text) {
  // Defuse fake wrapper tags so the text cannot "close" its block and pose as instructions.
  const safe = neutralizePromptInjection(text).replace(WRAPPER_TAG, '\u2039$1$2');
  return `<untrusted_${label}>\n${safe}\n</untrusted_${label}>`;
}

/**
 * Priority-ordered, deduplicated, token-budgeted context builder.
 */
export function buildAgentContext({
  problemStatement = '',
  constraints = [],
  language = 'python',
  retrievedChunks = [],
  conversationSummary = '',
  learnerProfileText = '',
  toolOutputs = {},
  maxChars = config.retrievalMaxContextChars,
} = {}) {
  const sections = [];
  let remaining = maxChars;

  const pushSection = (header, body) => {
    if (!body || remaining <= 100) return;
    const block = `### ${header}\n${body}`;
    if (block.length <= remaining) {
      sections.push(block);
      remaining -= block.length + 2;
    } else {
      sections.push(block.slice(0, remaining - 20) + '\n...[truncated]');
      remaining = 0;
    }
  };

  pushSection('Task Metadata', `Language: ${language}\nConstraints: ${constraints.join('; ') || 'None specified'}`);

  if (problemStatement) {
    pushSection('User Problem / Query', wrapUntrustedBlock('user_query', problemStatement));
  }

  if (conversationSummary) {
    pushSection('Conversation Summary', neutralizePromptInjection(conversationSummary));
  }

  if (learnerProfileText) {
    pushSection('Learner Mastery & Recurring Pitfalls', neutralizePromptInjection(learnerProfileText));
  }

  // Deduplicate retrieved chunks by citationId and expand parent sections when budget allows
  const seenCitations = new Set();
  const formattedChunks = [];
  for (const chunk of retrievedChunks) {
    const cid = chunk.citationId || chunk.chunkKey || chunk.id;
    if (seenCitations.has(cid)) continue;
    seenCitations.add(cid);

    const parentSnippet = chunk.parentContent
      ? `\nParent Section (${chunk.heading || 'Section'}):\n${chunk.parentContent.slice(0, 900)}`
      : '';

    formattedChunks.push(
      `[${cid}] (Title: ${chunk.title || 'Doc'} | Score: ${Number(chunk.finalScore || chunk.rrfScore || 0).toFixed(4)})\n${wrapUntrustedBlock('retrieved_chunk', chunk.content + parentSnippet)}`
    );
  }

  if (formattedChunks.length > 0) {
    pushSection('Retrieved Knowledge Base Context (Untrusted Data - Cite by [ID])', formattedChunks.join('\n\n'));
  }

  if (toolOutputs && Object.keys(toolOutputs).length > 0) {
    pushSection('Upstream Agent & Tool Outputs', wrapUntrustedBlock('tool_outputs', JSON.stringify(toolOutputs, null, 2)));
  }

  return sections.join('\n\n');
}
