import { BaseSourceConnector, normalizeSourceDocument } from './baseConnector.js';

const CODEFORCES_API_BASE = 'https://codeforces.com/api';

function ratingToDifficulty(rating) {
  if (!rating) return 'medium';
  if (rating <= 1100) return 'easy';
  if (rating <= 1700) return 'medium';
  return 'hard';
}

/**
 * Official publicly documented Codeforces API adapter (problemset.problems).
 * Fetches permitted problem metadata (contestId, index, name, rating, tags, URL)
 * with rate limiting — never scrapes HTML or bypasses platform restrictions.
 */
export class CodeforcesSourceConnector extends BaseSourceConnector {
  constructor(sourceConfig) {
    super(sourceConfig);
    this.tags = sourceConfig.tags || [];
    this.limit = Number(sourceConfig.limit || 25);
    this.minDelayMs = Number(sourceConfig.minDelayMs || 500);
  }

  async fetchDocuments() {
    const url = new URL(`${CODEFORCES_API_BASE}/problemset.problems`);
    if (this.tags.length > 0) {
      url.searchParams.set('tags', this.tags.join(';'));
    }

    const res = await fetch(url.toString(), {
      headers: { Accept: 'application/json', 'User-Agent': 'dsa-intelligence-platform/3.0' },
      signal: AbortSignal.timeout(10000),
    });

    if (!res.ok) {
      throw new Error(`Codeforces API HTTP ${res.status}: ${res.statusText}`);
    }

    const payload = await res.json();
    if (payload.status !== 'OK' || !payload.result?.problems) {
      throw new Error(`Codeforces API error: ${payload.comment || 'Unexpected response'}`);
    }

    const statsMap = new Map();
    for (const st of payload.result.problemStatistics || []) {
      statsMap.set(`${st.contestId}-${st.index}`, st.solvedCount || 0);
    }

    const selected = payload.result.problems.slice(0, this.limit);
    await new Promise((r) => setTimeout(r, this.minDelayMs));

    return selected.map((prob) => {
      const problemId = `${prob.contestId}${prob.index}`;
      const problemUrl = `https://codeforces.com/problemset/problem/${prob.contestId}/${prob.index}`;
      const solvedCount = statsMap.get(`${prob.contestId}-${prob.index}`) ?? 0;
      const difficulty = ratingToDifficulty(prob.rating);
      const tags = Array.isArray(prob.tags) ? prob.tags : [];

      const rawText = [
        `# Codeforces Problem ${problemId}: ${prob.name}`,
        `Contest ID: ${prob.contestId} | Index: ${prob.index}`,
        `Difficulty Rating: ${prob.rating || 'Unrated'} (${difficulty})`,
        `Topics / Tags: ${tags.join(', ') || 'general'}`,
        `Solved Count: ${solvedCount}`,
        `Official Problem URL: ${problemUrl}`,
        `Note: Problem metadata imported via official Codeforces Public API (problemset.problems).`,
      ].join('\n');

      return normalizeSourceDocument({
        externalId: `cf-${problemId}`,
        title: `${problemId}: ${prob.name}`,
        docType: 'problem',
        language: 'agnostic',
        difficulty,
        topics: tags,
        sourceUrl: problemUrl,
        rawText,
        license: 'Codeforces Public API Metadata',
        attribution: 'Codeforces Official Public API (https://codeforces.com/apiHelp)',
        metadata: {
          platform: 'codeforces',
          contestId: prob.contestId,
          index: prob.index,
          rating: prob.rating || null,
          solvedCount,
          tags,
        },
      });
    });
  }
}
