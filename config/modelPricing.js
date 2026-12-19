/**
 * Reference model token pricing in micro-USD per 1,000 tokens (1 USD = 1,000,000 micros).
 * Exact integer math avoids floating-point drift in FinOps margin calculations.
 * Update rates here when provider pricing changes.
 */
export const MODEL_PRICING_MICROS_PER_1K = Object.freeze({
  'gemini-2.5-flash': Object.freeze({ input: 300, output: 2500 }),       // $0.30 / 1M in, $2.50 / 1M out
  'gemini-2.5-pro': Object.freeze({ input: 1250, output: 10000 }),       // $1.25 / 1M in, $10.00 / 1M out
  'gemini-3-flash-preview': Object.freeze({ input: 500, output: 3000 }), // $0.50 / 1M in, $3.00 / 1M out
  'gemini-2.0-flash': Object.freeze({ input: 100, output: 400 }),        // $0.10 / 1M in, $0.40 / 1M out
  default: Object.freeze({ input: 500, output: 2500 }),
});

export function estimateCostUsdMicros({ model = '', inputTokens = 0, outputTokens = 0, totalTokens = 0 } = {}) {
  const rate = MODEL_PRICING_MICROS_PER_1K[String(model)] || MODEL_PRICING_MICROS_PER_1K.default;
  let inTok = Math.max(0, Math.round(Number(inputTokens) || 0));
  let outTok = Math.max(0, Math.round(Number(outputTokens) || 0));
  const totTok = Math.max(0, Math.round(Number(totalTokens) || 0));
  if (inTok === 0 && outTok === 0 && totTok > 0) {
    // Approximate 65% prompt / 35% completion when provider only reports totalTokenCount.
    inTok = Math.round(totTok * 0.65);
    outTok = totTok - inTok;
  }
  const raw = (inTok * rate.input + outTok * rate.output) / 1000;
  return Math.max(0, Math.round(raw));
}
