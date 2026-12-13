import { query as pgQuery } from '../db/pool.js';
import { cacheService } from './cacheService.js';
import { evaluateInputGuardrail } from '../prompts/guardrails.js';
import { logger } from '../core/utils/logger.js';

const CODEFORCES_API_BASE = 'https://codeforces.com/api';
const BLOCKED_HOSTS = /^(localhost|127\.|10\.|172\.(1[6-9]|2\d|3[01])\.|192\.168\.|169\.254\.|0\.0\.0\.0|\[::1\]|\[f[cd]|\[fe80)/i;

export function assertSafePublicHttpUrl(rawUrl) {
  let parsed;
  try {
    parsed = new URL(String(rawUrl).trim());
  } catch {
    throw Object.assign(new Error('Invalid URL format.'), { statusCode: 400 });
  }
  if (!['http:', 'https:'].includes(parsed.protocol)) {
    throw Object.assign(new Error('Unsupported URL protocol.'), { statusCode: 400 });
  }
  if (BLOCKED_HOSTS.test(parsed.hostname)) {
    throw Object.assign(new Error(`Blocked non-public URL host: ${parsed.hostname}`), { statusCode: 400 });
  }
  if (/leetcode\.com\/graphql/i.test(rawUrl)) {
    throw Object.assign(
      new Error('Undocumented LeetCode GraphQL endpoints are disallowed; provide a canonical problem page URL and statement.'),
      { statusCode: 400 }
    );
  }
  return parsed;
}

let lastCodeforcesCallAt = 0;

async function throttleCodeforces(minIntervalMs = 1200) {
  const elapsed = Date.now() - lastCodeforcesCallAt;
  if (elapsed < minIntervalMs) {
    await new Promise((r) => setTimeout(r, minIntervalMs - elapsed));
  }
  lastCodeforcesCallAt = Date.now();
}

export function ratingToDifficulty(rating) {
  if (!rating) return 'medium';
  if (rating <= 1100) return 'easy';
  if (rating <= 1700) return 'medium';
  return 'hard';
}

export function normalizeLeetCodeUrl(rawUrl) {
  if (!rawUrl) return null;
  const parsed = assertSafePublicHttpUrl(rawUrl);
  const match = parsed.pathname.match(/^\/problems\/([a-z0-9-]+)/i);
  const slug = match ? match[1].toLowerCase() : null;
  const derivedTitle = slug
    ? slug
        .split('-')
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
        .join(' ')
    : null;
  return {
    canonicalUrl: slug ? `https://leetcode.com/problems/${slug}/` : parsed.toString(),
    slug,
    derivedTitle,
  };
}

export class PlatformService {
  constructor(deps = {}) {
    this.fetchFn = deps.fetchFn || globalThis.fetch;
    this.query = deps.query || pgQuery;
  }

  async fetchCodeforcesProblems({ tag = '', q = '', minRating = null, maxRating = null, limit = 20 } = {}) {
    const cleanTag = String(tag || '').trim().toLowerCase();
    const cacheKey = `cf:problemset:${cleanTag || 'all'}`;
    let payload = await cacheService.get(cacheKey);
    let cached = Boolean(payload);

    if (!payload) {
      await throttleCodeforces();
      const url = new URL(`${CODEFORCES_API_BASE}/problemset.problems`);
      if (cleanTag) {
        url.searchParams.set('tags', cleanTag);
      }

      const res = await this.fetchFn(url.toString(), {
        headers: { Accept: 'application/json', 'User-Agent': 'dsa-intelligence-platform/3.0' },
        signal: AbortSignal.timeout(12000),
      });
      if (!res.ok) {
        throw Object.assign(new Error(`Codeforces API HTTP ${res.status}: ${res.statusText}`), { statusCode: 502 });
      }
      const raw = await res.json();
      if (raw.status !== 'OK' || !Array.isArray(raw.result?.problems)) {
        throw Object.assign(new Error(`Codeforces API error: ${raw.comment || 'Unexpected response'}`), {
          statusCode: 502,
        });
      }

      const statsMap = new Map();
      for (const st of raw.result.problemStatistics || []) {
        statsMap.set(`${st.contestId}-${st.index}`, st.solvedCount || 0);
      }

      payload = raw.result.problems.slice(0, 800).map((prob) => {
        const code = `${prob.contestId}${prob.index}`;
        return {
          problemKey: `cf-${code.toLowerCase()}`,
          contestId: prob.contestId,
          index: prob.index,
          title: `${code}: ${prob.name}`,
          rawName: prob.name,
          platform: 'codeforces',
          rating: prob.rating || null,
          difficulty: ratingToDifficulty(prob.rating),
          topics: Array.isArray(prob.tags) ? prob.tags : [],
          solvedCount: statsMap.get(`${prob.contestId}-${prob.index}`) ?? 0,
          sourceUrl: `https://codeforces.com/problemset/problem/${prob.contestId}/${prob.index}`,
        };
      });

      await cacheService.set(cacheKey, payload, 300);
      cached = false;
    }

    const qLower = String(q || '').trim().toLowerCase();
    const minR = minRating !== null && minRating !== '' ? Number(minRating) : null;
    const maxR = maxRating !== null && maxRating !== '' ? Number(maxRating) : null;

    const filtered = payload.filter((item) => {
      if (minR !== null && (!item.rating || item.rating < minR)) return false;
      if (maxR !== null && (!item.rating || item.rating > maxR)) return false;
      if (qLower) {
        const hay = `${item.title} ${item.topics.join(' ')} ${item.contestId}${item.index}`.toLowerCase();
        if (!hay.includes(qLower)) return false;
      }
      return true;
    });

    const boundedLimit = Math.max(1, Math.min(50, Number(limit || 20)));
    return {
      platform: 'codeforces',
      apiSource: 'https://codeforces.com/api/problemset.problems',
      cached,
      totalMatched: filtered.length,
      problems: filtered.slice(0, boundedLimit),
    };
  }

  async fetchCodeforcesContests({ limit = 8 } = {}) {
    const cacheKey = 'cf:contests:gym=false';
    let list = await cacheService.get(cacheKey);
    let cached = Boolean(list);

    if (!list) {
      await throttleCodeforces();
      const res = await this.fetchFn(`${CODEFORCES_API_BASE}/contest.list?gym=false`, {
        headers: { Accept: 'application/json', 'User-Agent': 'dsa-intelligence-platform/3.0' },
        signal: AbortSignal.timeout(12000),
      });
      if (!res.ok) {
        throw Object.assign(new Error(`Codeforces Contests HTTP ${res.status}`), { statusCode: 502 });
      }
      const raw = await res.json();
      if (raw.status !== 'OK' || !Array.isArray(raw.result)) {
        throw Object.assign(new Error('Invalid Codeforces contest.list response'), { statusCode: 502 });
      }
      list = raw.result.slice(0, 30).map((c) => ({
        id: c.id,
        name: c.name,
        type: c.type,
        phase: c.phase, // 'BEFORE', 'CODING', 'FINISHED'
        durationSeconds: c.durationSeconds,
        startTimeSeconds: c.startTimeSeconds,
        url: `https://codeforces.com/contest/${c.id}`,
      }));
      await cacheService.set(cacheKey, list, 300);
      cached = false;
    }

    const bounded = Math.max(1, Math.min(20, Number(limit || 8)));
    return {
      platform: 'codeforces',
      apiSource: 'https://codeforces.com/api/contest.list?gym=false',
      cached,
      contests: list.slice(0, bounded),
    };
  }

  async importProblemToCatalog({
    problemKey,
    title,
    platform = 'codeforces',
    sourceUrl = null,
    difficulty = 'medium',
    rating = null,
    topics = [],
    statement = '',
    constraintsText = '',
    hints = [],
    userId = 'anonymous',
    actorRole = 'user',
  }) {
    const isAdmin = actorRole === 'admin';
    if (platform === 'curated' && !isAdmin) {
      throw Object.assign(new Error('Only admins can add curated problems.'), { statusCode: 403 });
    }

    let resolvedUrl = sourceUrl;
    let resolvedTitle = String(title || '').trim();
    let slug = null;

    if (sourceUrl) {
      if (platform === 'leetcode') {
        const normalized = normalizeLeetCodeUrl(sourceUrl);
        resolvedUrl = normalized.canonicalUrl;
        slug = normalized.slug;
        if (!resolvedTitle && normalized.derivedTitle) {
          resolvedTitle = normalized.derivedTitle;
        }
      } else {
        resolvedUrl = assertSafePublicHttpUrl(sourceUrl).toString();
      }
    }

    if (!resolvedTitle) {
      throw Object.assign(new Error('Problem title is required.'), { statusCode: 400 });
    }

    const cleanKey =
      String(problemKey || '').trim() ||
      (slug ? `lc-${slug}` : `${platform}-${resolvedTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 60)}`);

    const resolvedStatement =
      String(statement || '').trim() ||
      `Solve ${resolvedTitle} (${platform}). Topics: ${(topics || []).join(', ') || 'algorithms'}.${
        resolvedUrl ? ` Reference: ${resolvedUrl}` : ''
      }`;

    const guard = evaluateInputGuardrail({ query: `${resolvedTitle}\n${resolvedStatement}\n${constraintsText}` });
    if (!guard.allowed) {
      throw Object.assign(new Error(guard.safeMessage), { statusCode: 400 });
    }

    // Only admins may change an existing problem. For everyone else an existing key is
    // left untouched (ON CONFLICT DO NOTHING) and the stored problem is returned as-is.
    const onConflict = isAdmin
      ? `ON CONFLICT (problem_key) DO UPDATE SET
         title = EXCLUDED.title,
         source_platform = EXCLUDED.source_platform,
         source_url = COALESCE(EXCLUDED.source_url, dsa_problems.source_url),
         difficulty = EXCLUDED.difficulty,
         rating = COALESCE(EXCLUDED.rating, dsa_problems.rating),
         topics = EXCLUDED.topics,
         statement = EXCLUDED.statement,
         constraints_text = EXCLUDED.constraints_text,
         hints = CASE WHEN jsonb_array_length(EXCLUDED.hints) > 0 THEN EXCLUDED.hints ELSE dsa_problems.hints END,
         updated_at = NOW()`
      : 'ON CONFLICT (problem_key) DO NOTHING';

    const res = await this.query(
      `INSERT INTO dsa_problems (
         problem_key, title, source_platform, source_url, difficulty, rating, topics, statement, constraints_text, hints, metadata
       ) VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9, $10::jsonb, $11::jsonb)
       ${onConflict}
       RETURNING *`,
      [
        cleanKey,
        resolvedTitle.slice(0, 200),
        platform,
        resolvedUrl,
        difficulty,
        rating ? Number(rating) : null,
        JSON.stringify(Array.isArray(topics) ? topics : []),
        resolvedStatement,
        String(constraintsText || ''),
        JSON.stringify(Array.isArray(hints) ? hints : []),
        JSON.stringify({ importedBy: userId, importedAt: new Date().toISOString() }),
      ]
    );

    if (!res.rows[0]) {
      const existing = await this.query('SELECT * FROM dsa_problems WHERE problem_key = $1 LIMIT 1', [cleanKey]);
      logger.info({ event: 'platform_problem_import_existing_kept', problemKey: cleanKey, userId });
      return existing.rows[0];
    }

    logger.info({ event: 'platform_problem_imported', problemKey: cleanKey, platform, userId });
    return res.rows[0];
  }
}

export const platformService = new PlatformService();
