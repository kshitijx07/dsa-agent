import React, { useState, useEffect } from 'react';
import {
  Database,
  Search,
  RefreshCw,
  Layers,
  CheckCircle2,
  ShieldAlert,
  Globe,
  ExternalLink,
  Code2,
  Calendar,
} from 'lucide-react';
import PinterestCard from './PinterestCard';
import {
  authFetch,
  apiJson,
  fetchCodeforcesProblemsRequest,
  fetchCodeforcesContestsRequest,
  importPlatformProblemRequest,
} from '../utils/apiClient';

const DEFAULT_URIS = {
  codeforces: 'https://codeforces.com/api/problemset.problems',
  pdf: './docs/dsa.pdf',
  markdown: './docs/ARCHITECTURE.md',
  url: 'https://',
};

const CF_TAGS = ['', 'dp', 'graphs', 'trees', 'binary search', 'greedy', 'two pointers', 'math', 'data structures'];

export default function KnowledgeExplorer({
  cards = [],
  stats = {},
  user = null,
  onOpenAuth,
  onSelectCard,
  onAnalyzeCode,
  onOpenProblemInWorkspace,
  onRefreshStats,
  onAskTopic,
}) {
  const [searchQuery, setSearchQuery] = useState('');
  const [hybridMode, setHybridMode] = useState('hybrid');
  const [searchResults, setSearchResults] = useState([]);
  const [searchError, setSearchError] = useState('');
  const [jobs, setJobs] = useState([]);
  const [sourceType, setSourceType] = useState('codeforces');
  const [sourceUri, setSourceUri] = useState(DEFAULT_URIS.codeforces);
  const [syncLoading, setSyncLoading] = useState(false);
  const [syncFeedback, setSyncFeedback] = useState(null);

  // Live Platform Feed State (Codeforces Official API + Authorized LeetCode URL Import)
  const [platformTab, setPlatformTab] = useState('codeforces');
  const [cfTag, setCfTag] = useState('dp');
  const [cfRatingBand, setCfRatingBand] = useState('all');
  const [cfQuery, setCfQuery] = useState('');
  const [cfProblems, setCfProblems] = useState([]);
  const [cfContests, setCfContests] = useState([]);
  const [cfLoading, setCfLoading] = useState(false);
  const [cfError, setCfError] = useState('');
  const [importingKey, setImportingKey] = useState('');

  // LeetCode / External Authorized URL Form State
  const [lcUrl, setLcUrl] = useState('https://leetcode.com/problems/trapping-rain-water/');
  const [lcTitle, setLcTitle] = useState('');
  const [lcDifficulty, setLcDifficulty] = useState('hard');
  const [lcTopics, setLcTopics] = useState('two-pointers, monotonic-stack, dp');
  const [lcStatement, setLcStatement] = useState('');
  const [lcSubmitting, setLcSubmitting] = useState(false);

  const loadJobs = () => {
    authFetch('/api/v1/ingestion/jobs')
      .then((r) => (r.ok ? r.json() : { jobs: [] }))
      .then((d) => setJobs(d.jobs || []))
      .catch(() => {});
  };

  const loadLiveCodeforces = async (overrideTag = cfTag) => {
    setCfLoading(true);
    setCfError('');
    let minRating = '';
    let maxRating = '';
    if (cfRatingBand === 'easy') {
      minRating = '800';
      maxRating = '1100';
    } else if (cfRatingBand === 'medium') {
      minRating = '1200';
      maxRating = '1700';
    } else if (cfRatingBand === 'hard') {
      minRating = '1800';
      maxRating = '3500';
    }

    try {
      const [probData, contestData] = await Promise.all([
        fetchCodeforcesProblemsRequest({
          tag: overrideTag,
          q: cfQuery,
          minRating,
          maxRating,
          limit: 12,
        }),
        fetchCodeforcesContestsRequest(4),
      ]);
      setCfProblems(probData.problems || []);
      setCfContests(contestData.contests || []);
    } catch (err) {
      setCfError(err.message || 'Could not reach Codeforces Official API.');
    } finally {
      setCfLoading(false);
    }
  };

  useEffect(() => {
    loadJobs();
    loadLiveCodeforces('dp');
  }, []);

  const handleImportAndSolve = async (item) => {
    setImportingKey(item.problemKey);
    setCfError('');
    try {
      const data = await importPlatformProblemRequest({
        problemKey: item.problemKey,
        title: item.title,
        platform: 'codeforces',
        sourceUrl: item.sourceUrl,
        difficulty: item.difficulty,
        rating: item.rating,
        topics: item.topics || [],
      });
      onRefreshStats?.();
      onOpenProblemInWorkspace?.(data.problem.problem_key);
    } catch (err) {
      setCfError(err.message);
    } finally {
      setImportingKey('');
    }
  };

  const handleImportLeetCodeUrl = async (e) => {
    e.preventDefault();
    setLcSubmitting(true);
    setCfError('');
    try {
      const topics = lcTopics
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);
      const data = await importPlatformProblemRequest({
        title: lcTitle,
        platform: 'leetcode',
        sourceUrl: lcUrl,
        difficulty: lcDifficulty,
        topics,
        statement: lcStatement,
      });
      onRefreshStats?.();
      onOpenProblemInWorkspace?.(data.problem.problem_key);
    } catch (err) {
      setCfError(err.message);
    } finally {
      setLcSubmitting(false);
    }
  };

  const handleSourceTypeChange = (nextType) => {
    setSourceType(nextType);
    setSourceUri(DEFAULT_URIS[nextType] || '');
  };

  const handleHybridSearch = async () => {
    if (!searchQuery.trim()) return;
    setSearchError('');
    try {
      const data = await apiJson('/api/v1/mcp/query', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: searchQuery, topK: 5, mode: hybridMode }),
      });
      setSearchResults(data.matches || []);
    } catch (err) {
      setSearchError(err.message);
      setSearchResults([]);
    }
  };

  const handleTriggerSync = async () => {
    setSyncLoading(true);
    setSyncFeedback(null);
    try {
      const data = await apiJson('/api/v1/ingestion/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sourceKey: `${sourceType}-${Date.now()}`,
          sourceType,
          uri: sourceUri,
          limit: 10,
          mode: 'incremental',
          asyncQueue: true,
        }),
      });
      setSyncFeedback({
        type: 'success',
        message: `Queued (${data.job?.job_type || 'incremental'}) via ${stats.queueMode || 'postgresql-local'}.`,
      });
      loadJobs();
      onRefreshStats?.();
    } catch (err) {
      setSyncFeedback({
        type: 'error',
        message: err.message || 'Admin permission required.',
        needsAuth: err.status === 401,
      });
    } finally {
      setSyncLoading(false);
    }
  };

  const filteredCards = cards.filter(
    (c) =>
      c.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      c.category.toLowerCase().includes(searchQuery.toLowerCase()) ||
      c.description.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-5 text-zinc-900 dark:text-zinc-100">
      {/* Live Coding Platforms Panel (Codeforces Official API + Legal LeetCode URL Import) */}
      <div className="surface-card rounded-2xl p-5 space-y-4 shadow-2xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Globe className="w-4 h-4 text-emerald-500" />
            <span className="text-sm font-semibold">Live Problem Platforms</span>
          </div>

          <div className="flex items-center gap-1 bg-[var(--bg-elevated)] p-1 rounded-full border border-[var(--border-subtle)] text-xs">
            <button
              type="button"
              onClick={() => {
                setPlatformTab('codeforces');
                setCfError('');
              }}
              className={`px-3 py-1 rounded-full font-medium transition-colors ${
                platformTab === 'codeforces'
                  ? 'bg-white dark:bg-[#1c2936] text-zinc-900 dark:text-white shadow-2xs'
                  : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200'
              }`}
            >
              Codeforces (Live API)
            </button>
            <button
              type="button"
              onClick={() => {
                setPlatformTab('leetcode');
                setCfError('');
              }}
              className={`px-3 py-1 rounded-full font-medium transition-colors ${
                platformTab === 'leetcode'
                  ? 'bg-white dark:bg-[#1c2936] text-zinc-900 dark:text-white shadow-2xs'
                  : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200'
              }`}
            >
              LeetCode URL Import
            </button>
          </div>
        </div>

        {cfError && (
          <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-600 dark:text-rose-300">
            {cfError}
          </div>
        )}

        {platformTab === 'codeforces' ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={cfTag}
                onChange={(e) => setCfTag(e.target.value)}
                className="px-3 py-1.5 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs focus:outline-none"
              >
                {CF_TAGS.map((t) => (
                  <option key={t || 'all'} value={t}>
                    {t ? `Tag: ${t}` : 'All tags'}
                  </option>
                ))}
              </select>

              <select
                value={cfRatingBand}
                onChange={(e) => setCfRatingBand(e.target.value)}
                className="px-3 py-1.5 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs focus:outline-none"
              >
                <option value="all">Any rating</option>
                <option value="easy">800–1100 (Easy)</option>
                <option value="medium">1200–1700 (Medium)</option>
                <option value="hard">1800+ (Hard)</option>
              </select>

              <input
                type="text"
                value={cfQuery}
                onChange={(e) => setCfQuery(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && loadLiveCodeforces()}
                placeholder="Filter title or contest ID..."
                className="px-3.5 py-1.5 rounded-full bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs w-52 focus:outline-none focus:border-emerald-500"
              />

              <button
                type="button"
                onClick={() => loadLiveCodeforces()}
                disabled={cfLoading}
                className="px-4 py-1.5 rounded-full bg-emerald-700 dark:bg-emerald-500 text-white dark:text-slate-950 text-xs font-semibold flex items-center gap-1.5 hover:opacity-90"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${cfLoading ? 'animate-spin' : ''}`} />
                Fetch Live
              </button>
            </div>

            {cfProblems.length > 0 && (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {cfProblems.slice(0, 6).map((p) => (
                  <div
                    key={p.problemKey}
                    className="p-3.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] flex flex-col justify-between gap-2.5"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-2 text-[10px] font-mono">
                        <span className="px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-700 dark:text-emerald-300">
                          {p.rating ? `Rating ${p.rating}` : p.difficulty}
                        </span>
                        <span className="text-zinc-500">{p.solvedCount.toLocaleString()} solved</span>
                      </div>
                      <div className="text-xs font-semibold line-clamp-1">{p.title}</div>
                      <div className="flex flex-wrap gap-1">
                        {(p.topics || []).slice(0, 3).map((tag) => (
                          <span key={tag} className="px-1.5 py-0.5 rounded bg-[var(--bg-elevated)] text-[10px] text-zinc-500">
                            {tag}
                          </span>
                        ))}
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-[var(--border-subtle)]">
                      <a
                        href={p.sourceUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] text-sky-600 dark:text-sky-400 hover:underline"
                      >
                        Problem <ExternalLink className="w-3 h-3" />
                      </a>
                      <button
                        type="button"
                        onClick={() => handleImportAndSolve(p)}
                        disabled={importingKey === p.problemKey}
                        className="px-2.5 py-1 rounded-full bg-zinc-900 dark:bg-white text-white dark:text-black text-[11px] font-medium flex items-center gap-1 hover:opacity-90"
                      >
                        <Code2 className="w-3 h-3" />
                        {importingKey === p.problemKey ? 'Opening...' : 'Solve'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {cfContests.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px]">
                <span className="inline-flex items-center gap-1 text-zinc-500 font-medium">
                  <Calendar className="w-3.5 h-3.5 text-sky-500" /> Contests:
                </span>
                {cfContests.slice(0, 3).map((c) => (
                  <a
                    key={c.id}
                    href={c.url}
                    target="_blank"
                    rel="noreferrer"
                    className="px-2.5 py-1 rounded-full bg-[var(--bg-canvas)] border border-[var(--border-subtle)] hover:border-sky-500/50 truncate max-w-[260px]"
                  >
                    {c.phase === 'BEFORE' ? 'Upcoming: ' : ''}
                    {c.name}
                  </a>
                ))}
              </div>
            )}
          </div>
        ) : (
          <form onSubmit={handleImportLeetCodeUrl} className="space-y-3">
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
              Uses canonical LeetCode URLs and user-supplied problem notes cleanly without scraping gated endpoints.
            </p>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
              <input
                type="url"
                required
                value={lcUrl}
                onChange={(e) => setLcUrl(e.target.value)}
                placeholder="https://leetcode.com/problems/trapping-rain-water/"
                className="md:col-span-2 px-3.5 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs focus:outline-none focus:border-emerald-500"
              />
              <select
                value={lcDifficulty}
                onChange={(e) => setLcDifficulty(e.target.value)}
                className="px-3 py-2 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs focus:outline-none"
              >
                <option value="easy">Easy</option>
                <option value="medium">Medium</option>
                <option value="hard">Hard</option>
              </select>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              <input
                type="text"
                value={lcTitle}
                onChange={(e) => setLcTitle(e.target.value)}
                placeholder="Title (auto-derived from URL if blank)"
                className="px-3.5 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs focus:outline-none focus:border-emerald-500"
              />
              <input
                type="text"
                value={lcTopics}
                onChange={(e) => setLcTopics(e.target.value)}
                placeholder="Topics (comma-separated)"
                className="px-3.5 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs focus:outline-none focus:border-emerald-500"
              />
            </div>
            <div className="flex flex-col sm:flex-row gap-2.5">
              <textarea
                rows={2}
                value={lcStatement}
                onChange={(e) => setLcStatement(e.target.value)}
                placeholder="Optional problem notes or constraints to pass into AI Workspace..."
                className="flex-1 p-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs focus:outline-none focus:border-emerald-500"
              />
              <button
                type="submit"
                disabled={lcSubmitting}
                className="px-5 py-2.5 rounded-full bg-emerald-700 dark:bg-emerald-500 text-white dark:text-slate-950 text-xs font-semibold self-end hover:opacity-90"
              >
                {lcSubmitting ? 'Importing...' : 'Add & Solve'}
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Knowledge Search Bar */}
      <div className="surface-card rounded-2xl p-5 space-y-4 shadow-2xs">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-sm font-semibold">
            <Database className="w-4 h-4 text-sky-500" />
            <span>Knowledge</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={hybridMode}
              onChange={(e) => setHybridMode(e.target.value)}
              className="px-3 py-2 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs font-medium focus:outline-none"
            >
              <option value="hybrid">Hybrid</option>
              <option value="dense">Dense</option>
              <option value="lexical">Lexical</option>
            </select>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleHybridSearch()}
              placeholder="Search concepts or filter cards..."
              className="px-4 py-2 rounded-full bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs w-64 focus:outline-none focus:border-sky-500"
            />
            <button
              type="button"
              onClick={handleHybridSearch}
              className="px-4 py-2 rounded-full bg-zinc-900 dark:bg-white text-white dark:text-black text-xs font-semibold flex items-center gap-1.5 hover:opacity-90"
            >
              <Search className="w-3.5 h-3.5" /> Search
            </button>
          </div>
        </div>

        {searchError && (
          <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-600 dark:text-rose-300">
            {searchError}
          </div>
        )}

        {searchResults.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
            {searchResults.map((hit) => (
              <div
                key={hit.id || hit.rank}
                className="p-3.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] space-y-1"
              >
                <div className="flex items-center justify-between text-[10px] font-mono text-sky-600 dark:text-sky-400">
                  <span>[{hit.citationId}]</span>
                  <span>{Number(hit.finalScore || hit.rrfScore || 0).toFixed(4)}</span>
                </div>
                <div className="text-xs font-semibold">{hit.title} {hit.heading ? `— ${hit.heading}` : ''}</div>
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400 line-clamp-3">{hit.content}</p>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Source Sync */}
      <div className="surface-card rounded-2xl p-5 space-y-3 shadow-2xs">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-500 flex items-center gap-2">
            <Layers className="w-3.5 h-3.5 text-sky-500" /> Sync Sources
          </h3>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={sourceType}
              onChange={(e) => handleSourceTypeChange(e.target.value)}
              className="px-3 py-1.5 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs focus:outline-none"
            >
              <option value="codeforces">Codeforces API</option>
              <option value="pdf">Seed PDF</option>
              <option value="markdown">Markdown</option>
              <option value="url">Authorized URL</option>
            </select>
            <input
              type="text"
              value={sourceUri}
              onChange={(e) => setSourceUri(e.target.value)}
              className="px-3.5 py-1.5 rounded-full bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs w-60 focus:outline-none focus:border-sky-500"
            />
            <button
              type="button"
              onClick={loadJobs}
              className="px-3 py-1.5 rounded-full bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-xs font-medium"
            >
              Refresh
            </button>
            <button
              type="button"
              onClick={handleTriggerSync}
              disabled={syncLoading}
              className="px-3.5 py-1.5 rounded-full bg-zinc-900 dark:bg-white text-white dark:text-black text-xs font-semibold flex items-center gap-1.5 hover:opacity-90"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncLoading ? 'animate-spin' : ''}`} />
              Queue Sync
            </button>
          </div>
        </div>

        {syncFeedback && (
          <div
            className={`p-3 rounded-xl text-xs flex items-center justify-between gap-2 border ${
              syncFeedback.type === 'error'
                ? 'bg-rose-500/10 border-rose-500/30 text-rose-600 dark:text-rose-300'
                : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
            }`}
          >
            <span className="flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 shrink-0" />
              {syncFeedback.message}
              {user && user.role !== 'admin' ? ' (Admin required)' : ''}
            </span>
            {syncFeedback.needsAuth && onOpenAuth && (
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => onOpenAuth('login')}
                  className="px-2.5 py-1 rounded-full bg-rose-600 text-white font-semibold hover:bg-rose-500"
                >
                  Sign in
                </button>
                <button
                  type="button"
                  onClick={() => onOpenAuth('signup')}
                  className="px-2.5 py-1 rounded-full bg-zinc-800 text-zinc-200 font-semibold hover:bg-zinc-700"
                >
                  Sign up
                </button>
              </div>
            )}
          </div>
        )}

        {jobs.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
            {jobs.slice(0, 6).map((j) => (
              <div
                key={j.id}
                className="px-3 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-[11px] font-mono flex items-center justify-between"
              >
                <span className="truncate">{j.source_key || j.job_type}</span>
                <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                  <CheckCircle2 className="w-3 h-3" /> {j.status}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Knowledge Cards */}
      <div className="masonry-grid">
        {filteredCards.map((card) => (
          <PinterestCard
            key={card.id}
            card={card}
            onSelectCard={onSelectCard}
            onAnalyzeCode={(snippet) => onAnalyzeCode?.(snippet)}
            onAskAboutTopic={onAskTopic}
          />
        ))}
      </div>
    </div>
  );
}
