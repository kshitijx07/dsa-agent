import { BaseSourceConnector, normalizeSourceDocument } from './baseConnector.js';
import { safeFetch } from '../../core/utils/safeFetch.js';

const CODE_EXT_TO_LANG = {
  cpp: 'cpp',
  cc: 'cpp',
  cxx: 'cpp',
  hpp: 'cpp',
  h: 'cpp',
  py: 'python',
  java: 'java',
  js: 'javascript',
  mjs: 'javascript',
  ts: 'javascript',
  md: 'agnostic',
  txt: 'agnostic',
};

export function parseGitHubRepoUrl(rawUrl) {
  const parsed = new URL(String(rawUrl || '').trim());
  if (!['https:', 'http:'].includes(parsed.protocol)) {
    throw Object.assign(new Error('Unsupported GitHub URL protocol.'), { statusCode: 400 });
  }
  const host = parsed.hostname.toLowerCase();
  if (host !== 'github.com' && host !== 'www.github.com') {
    throw Object.assign(new Error('Only public github.com repository URLs are permitted.'), { statusCode: 400 });
  }
  const parts = parsed.pathname.replace(/\.git$/i, '').split('/').filter(Boolean);
  if (parts.length < 2) {
    throw Object.assign(new Error('GitHub URL must include owner and repository name (e.g. https://github.com/user/dsa-repo).'), {
      statusCode: 400,
    });
  }
  const [owner, repo] = parts;
  let branch = '';
  if (parts[2] === 'tree' && parts[3]) {
    branch = parts[3];
  }
  return { owner, repo, branch };
}

export class GitHubRepoConnector extends BaseSourceConnector {
  constructor(sourceConfig, deps = {}) {
    super(sourceConfig);
    // GitHub hosts are fixed, so this is hardening: redirect checks and a size cap per file.
    this.fetchFn = deps.fetchFn || ((url, opts = {}) => safeFetch(url, { headers: opts.headers, timeoutMs: 12000, maxBytes: 5 * 1024 * 1024 }));
  }

  async fetchDocuments() {
    const repoUrl = this.sourceConfig.uri || this.sourceConfig.repoUrl;
    const { owner, repo, branch: urlBranch } = parseGitHubRepoUrl(repoUrl);
    const limit = Math.max(1, Math.min(25, Number(this.sourceConfig.limit || 10)));
    const headers = {
      Accept: 'application/vnd.github+json',
      'User-Agent': 'dsa-intelligence-platform/3.0',
    };

    let targetBranch = this.sourceConfig.branch || urlBranch;
    if (!targetBranch) {
      const repoRes = await this.fetchFn(`https://api.github.com/repos/${owner}/${repo}`, {
        headers,
        signal: AbortSignal.timeout(10000),
      });
      if (!repoRes.ok) {
        throw Object.assign(new Error(`GitHub repository lookup failed (${repoRes.status}). Ensure repo is public.`), {
          statusCode: repoRes.status === 404 ? 404 : 502,
        });
      }
      const repoJson = await repoRes.json();
      targetBranch = repoJson.default_branch || 'main';
    }

    const treeRes = await this.fetchFn(
      `https://api.github.com/repos/${owner}/${repo}/git/trees/${encodeURIComponent(targetBranch)}?recursive=1`,
      { headers, signal: AbortSignal.timeout(12000) }
    );
    if (!treeRes.ok) {
      throw Object.assign(new Error(`GitHub tree fetch failed (${treeRes.status}).`), { statusCode: 502 });
    }
    const treeJson = await treeRes.json();
    const candidates = (treeJson.tree || [])
      .filter((item) => {
        if (item.type !== 'blob') return false;
        if (item.size && item.size > 150000) return false;
        const ext = item.path.split('.').pop()?.toLowerCase() || '';
        return Boolean(CODE_EXT_TO_LANG[ext]);
      })
      .slice(0, limit);

    const docs = [];
    for (const item of candidates) {
      const rawUrl = `https://raw.githubusercontent.com/${owner}/${repo}/${encodeURIComponent(targetBranch)}/${item.path}`;
      const rawRes = await this.fetchFn(rawUrl, { signal: AbortSignal.timeout(10000) });
      if (!rawRes.ok) continue;
      const content = await rawRes.text();
      if (!content.trim()) continue;

      const ext = item.path.split('.').pop()?.toLowerCase() || 'txt';
      const language = CODE_EXT_TO_LANG[ext] || 'agnostic';
      const isCode = ext !== 'md' && ext !== 'txt';
      const fileTitle = `${owner}/${repo}/${item.path}`;

      docs.push(
        normalizeSourceDocument({
          externalId: `gh-${owner}-${repo}-${item.path}`.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 140),
          title: fileTitle,
          docType: isCode ? 'code' : 'note',
          language,
          topics: ['github-sync', repo.toLowerCase()],
          sourceUrl: `https://github.com/${owner}/${repo}/blob/${targetBranch}/${item.path}`,
          rawText: content,
          license: 'github-public-repo',
          attribution: `${owner}/${repo}`,
          metadata: { owner, repo, branch: targetBranch, path: item.path },
        })
      );
    }

    return docs;
  }
}
