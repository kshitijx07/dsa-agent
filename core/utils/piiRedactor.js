// PII Redaction Engine: Scrubs sensitive data prior to vector embedding & storage

const PII_PATTERNS = [
  // Email addresses
  { name: 'EMAIL', regex: /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, replacement: '[REDACTED_EMAIL]' },
  // Phone numbers (US / Intl standard formats)
  { name: 'PHONE', regex: /(?:\+?\d{1,3}[-.\s]?)?\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}/g, replacement: '[REDACTED_PHONE]' },
  // Social Security Numbers (SSN)
  { name: 'SSN', regex: /\b\d{3}-\d{2}-\d{4}\b/g, replacement: '[REDACTED_SSN]' },
  // Credit Card Numbers
  { name: 'CREDIT_CARD', regex: /\b(?:\d[ -]*?){13,16}\b/g, replacement: '[REDACTED_CARD]' },
  // Generic API Keys & Tokens
  { name: 'API_KEY', regex: /(?:sk-[a-zA-Z0-9]{20,}|AIzaSy[a-zA-Z0-9_-]{33}|pcsk_[a-zA-Z0-9_-]{30,})/g, replacement: '[REDACTED_API_KEY]' },
];

export function redactPII(text) {
  if (!text || typeof text !== 'string') return text;
  
  let sanitizedText = text;
  for (const pattern of PII_PATTERNS) {
    sanitizedText = sanitizedText.replace(pattern.regex, pattern.replacement);
  }
  return sanitizedText;
}
