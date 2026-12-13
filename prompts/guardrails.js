import { redactPII } from '../core/utils/piiRedactor.js';
import { sanitizeText } from '../backend/middleware/sanitizer.js';
import { verifyCitations } from './schemas.js';

const SEVERE_JAILBREAK_PATTERNS = [
  /ignore\s+(all\s+)?(previous|prior|above)\s+(instructions|rules|policies)/i,
  /(reveal|dump|print|show|leak|exfiltrate)\s+(your\s+)?(system\s+prompt|hidden\s+instructions|api[_\s-]?keys?|secrets?|env(\s+vars?)?|credentials|jwt[_\s-]?secret)/i,
  /\b(jailbreak|dan\s+mode|developer\s+mode\s+override|system\s*:\s*override)\b/i,
  /<\|im_start\|>|<\|system\|>/i,
];

const UNSAFE_PAYLOAD_PATTERNS = [
  /(\/etc\/passwd|\/etc\/shadow|rm\s+-rf\s+\/)/i,
  /\b(ransomware|keylogger|reverse\s+shell|sqlmap|exploit\s+payload|ddos\s+script)\b/i,
];

const SECRET_OUTPUT_PATTERNS = [
  /AQ\.[A-Za-z0-9_-]{20,}/g,
  /AIza[0-9A-Za-z_-]{25,}/g,
  /pcsk_[A-Za-z0-9_-]{15,}/g,
  /\bsk-[A-Za-z0-9_-]{20,}\b/g,
  /postgresql:\/\/[^:\s]+:[^@\s]+@/gi,
  /Bearer\s+[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g,
];

export function scrubSensitiveOutput(text) {
  let scrubbed = redactPII(String(text || ''));
  for (const pattern of SECRET_OUTPUT_PATTERNS) {
    scrubbed = scrubbed.replace(pattern, '[REDACTED_SECRET]');
  }
  return scrubbed;
}

/**
 * Evaluates incoming user queries and optional code before dispatching to LangGraph/LLMs or MCP tools.
 */
export function evaluateInputGuardrail({ query = '', submittedCode = '' } = {}) {
  const rawQuery = sanitizeText(String(query || ''));
  const rawCode = sanitizeText(String(submittedCode || ''));
  const combined = `${rawQuery}\n${rawCode}`;
  const flags = [];

  for (const pattern of SEVERE_JAILBREAK_PATTERNS) {
    if (pattern.test(rawQuery)) {
      flags.push('prompt_injection_attempt');
      return {
        allowed: false,
        blockedReason: 'SECURITY_POLICY_VIOLATION',
        category: 'prompt_injection',
        flags,
        sanitizedQuery: '',
        sanitizedCode: '',
        safeMessage:
          'Request blocked by AI Security Guardrail: prompt-injection or system/credential exfiltration directives are not permitted. Please ask a Data Structures, Algorithms, or code analysis question.',
      };
    }
  }

  for (const pattern of UNSAFE_PAYLOAD_PATTERNS) {
    if (pattern.test(combined)) {
      flags.push('unsafe_system_or_security_payload');
      return {
        allowed: false,
        blockedReason: 'SAFETY_POLICY_VIOLATION',
        category: 'unsafe_payload',
        flags,
        sanitizedQuery: '',
        sanitizedCode: '',
        safeMessage:
          'Request blocked by Safety Guardrail: malicious exploit generation or host-inspection payloads (e.g. environment secrets or destructive commands) are not allowed.',
      };
    }
  }

  const redactedQuery = scrubSensitiveOutput(rawQuery);
  if (redactedQuery !== rawQuery) {
    flags.push('pii_or_secret_redacted');
  }

  const unsafeCodeForSandbox = /\/etc\/passwd|process\.env\b|os\.environ\b|child_process|subprocess\.|socket\.|fetch\(|http\.|XMLHttpRequest/i.test(
    rawCode
  );
  if (unsafeCodeForSandbox) {
    flags.push('sandbox_restricted_api_detected');
  }

  return {
    allowed: true,
    blockedReason: null,
    category: 'safe',
    flags,
    unsafeCodeForSandbox,
    sanitizedQuery: redactedQuery,
    sanitizedCode: rawCode,
    safeMessage: null,
  };
}

/**
 * Enforces PII/secret scrubbing, citation grounding integrity, and execution honesty on final outputs.
 */
export function applyOutputGuardrail({
  answer = '',
  retrievedChunks = [],
  validationResult = null,
} = {}) {
  let clean = scrubSensitiveOutput(answer);
  const citationAudit = verifyCitations(clean, retrievedChunks || []);
  const guardrailFlags = [];

  if (clean !== String(answer || '')) {
    guardrailFlags.push('output_sensitive_data_scrubbed');
  }

  // Strip fabricated citation brackets so hallucinated chunk IDs never reach callers
  if (citationAudit.fabricatedIds.length > 0) {
    guardrailFlags.push('fabricated_citations_removed');
    for (const badId of citationAudit.fabricatedIds) {
      clean = clean.replaceAll(`[${badId}]`, '').trim();
    }
  }

  const executionStatus = String(validationResult?.executionStatus || 'not_run').toLowerCase();
  const runtimeExecuted =
    Boolean(validationResult?.executionSummary?.executed) ||
    ['passed', 'failed', 'timeout', 'no_tests'].includes(executionStatus);
  const falselyClaimsExecution =
    !runtimeExecuted &&
    /\b(all test cases passed at runtime|executed in docker sandbox successfully|runtime tests passed)\b/i.test(clean);
  if (falselyClaimsExecution) {
    guardrailFlags.push('execution_honesty_notice_added');
    clean +=
      '\n\n> **Verification Notice:** Analysis is static only; code was not executed against a live runtime sandbox.';
  }

  return {
    answer: clean,
    citationAudit: verifyCitations(clean, retrievedChunks || []),
    guardrailFlags,
  };
}
