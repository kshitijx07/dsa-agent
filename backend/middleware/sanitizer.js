// Input & Output Sanitizer Middleware to prevent prompt injections & XSS
export function sanitizeText(text) {
  if (!text || typeof text !== 'string') return text;

  // Remove potential script tags & malicious HTML
  let cleaned = text.replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '[REMOVED_SCRIPT]');
  
  // Neutralize common prompt injection trigger overrides
  cleaned = cleaned.replace(/SYSTEM\s*:\s*IGNORE\s*PREVIOUS\s*INSTRUCTIONS/gi, '[NEUTRALIZED_PROMPT_INJECTION]');
  cleaned = cleaned.replace(/DISREGARD\s*ALL\s*PRIOR\s*RULES/gi, '[NEUTRALIZED_PROMPT_INJECTION]');

  return cleaned.trim();
}

export function requestSanitizerMiddleware(req, res, next) {
  if (req.body) {
    if (typeof req.body.question === 'string') {
      req.body.question = sanitizeText(req.body.question);
    }
    if (typeof req.body.query === 'string') {
      req.body.query = sanitizeText(req.body.query);
    }
    if (typeof req.body.codeOrDescription === 'string') {
      req.body.codeOrDescription = sanitizeText(req.body.codeOrDescription);
    }
  }
  next();
}
