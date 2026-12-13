import { BaseSourceConnector, normalizeSourceDocument } from './baseConnector.js';

const BLOCKED_PRIVATE_HOSTS = /^(localhost|127\.|10\.|172\.(1[6-9]|2\d|3[01])\.|192\.168\.|169\.254\.|0\.0\.0\.0|\[::1\]|\[f[cd]|\[fe80)/i;

/**
 * Authorized external URL / curated JSON or Markdown dataset connector.
 * Explicitly avoids undocumented scraping of gated platforms (e.g. LeetCode private GraphQL)
 * and blocks SSRF private/metadata targets.
 */
export class AuthorizedUrlConnector extends BaseSourceConnector {
  async fetchDocuments() {
    const target = this.sourceConfig.uri;
    const parsed = new URL(target);
    if (!['http:', 'https:'].includes(parsed.protocol)) {
      throw new Error(`Unsupported URL protocol: ${parsed.protocol}`);
    }
    if (BLOCKED_PRIVATE_HOSTS.test(parsed.hostname)) {
      throw new Error(`Blocked non-public URL host: ${parsed.hostname}`);
    }
    if (/leetcode\.com\/graphql/i.test(target)) {
      throw new Error('Undocumented LeetCode GraphQL endpoints are disallowed; supply authorized problem metadata directly.');
    }

    const res = await fetch(target, {
      headers: { Accept: 'application/json, text/markdown, text/plain', 'User-Agent': 'dsa-intelligence-platform/3.0' },
      signal: AbortSignal.timeout(10000),
    });

    if (!res.ok) {
      throw new Error(`URL fetch failed (${res.status}): ${target}`);
    }

    const contentType = res.headers.get('content-type') || '';
    const body = await res.text();

    if (contentType.includes('application/json')) {
      const data = JSON.parse(body);
      const items = Array.isArray(data) ? data : [data];
      return items.map((item, idx) =>
        normalizeSourceDocument({
          externalId: String(item.id || item.slug || `${parsed.hostname}-${idx}`),
          title: item.title || this.sourceConfig.name || target,
          docType: item.docType || 'problem',
          language: item.language || 'agnostic',
          difficulty: item.difficulty || null,
          topics: item.topics || [],
          sourceUrl: item.url || target,
          rawText: item.content || item.statement || JSON.stringify(item, null, 2),
          license: item.license || this.sourceConfig.license || 'authorized-external',
          attribution: item.attribution || this.sourceConfig.attribution || parsed.hostname,
          metadata: { importedFrom: target },
        })
      );
    }

    return [
      normalizeSourceDocument({
        externalId: parsed.pathname.replace(/[^a-zA-Z0-9_-]/g, '_') || parsed.hostname,
        title: this.sourceConfig.name || target,
        docType: this.sourceConfig.docType || 'note',
        language: this.sourceConfig.language || 'agnostic',
        topics: this.sourceConfig.topics || ['dsa'],
        sourceUrl: target,
        rawText: body,
        license: this.sourceConfig.license || 'authorized-external',
        attribution: this.sourceConfig.attribution || parsed.hostname,
        metadata: { importedFrom: target, contentType },
      }),
    ];
  }
}
