// PII Redaction Engine: Scrubs sensitive data prior to vector embedding & storage

const PII_PATTERNS = [
  // Generic API Keys & Tokens MUST run before numeric patterns so digits inside keys are not partially stripped
  { name: 'API_KEY', regex: /(?:AQ\.[A-Za-z0-9_-]{20,}|sk-[a-zA-Z0-9]{20,}|AIza[0-9A-Za-z_-]{25,}|pcsk_[a-zA-Z0-9_-]{20,})/g, replacement: '[REDACTED_API_KEY]' },
  // Email addresses
  { name: 'EMAIL', regex: /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, replacement: '[REDACTED_EMAIL]' },
  // Social Security Numbers (SSN)
  { name: 'SSN', regex: /\b\d{3}-\d{2}-\d{4}\b/g, replacement: '[REDACTED_SSN]' },
  // Credit Card Numbers
  { name: 'CREDIT_CARD', regex: /\b(?:\d[ -]*?){13,16}\b/g, replacement: '[REDACTED_CARD]' },
  // Phone numbers (require formatting separators, parentheses, or international + prefix so 10^9..10^18 integer constraints are preserved)
  { name: 'PHONE', regex: /(?:\+\d{1,3}[-.\s]?|\(\d{3}\)[-.\s]?|\b\d{3}[-.\s])\d{3}[-.\s]?\d{4}\b/g, replacement: '[REDACTED_PHONE]' },
];

function isValidLuhn(digits) {
  let sum = 0;
  let alt = false;
  for (let i = digits.length - 1; i >= 0; i -= 1) {
    let n = Number(digits[i]);
    if (alt) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
    alt = !alt;
  }
  return sum % 10 === 0;
}

export function redactPII(text) {
  if (!text || typeof text !== 'string') return text;

  let sanitizedText = text;
  for (const pattern of PII_PATTERNS) {
    if (pattern.name === 'CREDIT_CARD') {
      sanitizedText = sanitizedText.replace(pattern.regex, (match) => {
        const digits = match.replace(/\D/g, '');
        const hasGrouping = /[ -]/.test(match);
        return digits.length >= 13 && digits.length <= 16 && (hasGrouping || isValidLuhn(digits))
          ? pattern.replacement
          : match;
      });
    } else {
      sanitizedText = sanitizedText.replace(pattern.regex, pattern.replacement);
    }
  }
  return sanitizedText;
}
