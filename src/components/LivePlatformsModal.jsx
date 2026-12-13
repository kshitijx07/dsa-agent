import React, { useState, useEffect } from 'react';
import { Globe, RefreshCw, ExternalLink, Code2, Calendar, X } from 'lucide-react';
import {
  fetchCodeforcesProblemsRequest,
  fetchCodeforcesContestsRequest,
  importPlatformProblemRequest,
} from '../utils/apiClient';

const CF_TAGS = ['', 'dp', 'graphs', 'trees', 'binary search', 'greedy', 'two pointers', 'math', 'data structures'];

export default function LivePlatformsModal({
  isOpen,
  onClose,
  onProblemImported,
}) {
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
    if (isOpen && cfProblems.length === 0 && !cfLoading) {
      loadLiveCodeforces('dp');
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleImportCodeforces = async (item) => {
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
      onProblemImported?.(data.problem);
      onClose?.();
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
      onProblemImported?.(data.problem);
      onClose?.();
    } catch (err) {
      setCfError(err.message);
    } finally {
      setLcSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="max-w-5xl w-full max-h-[88vh] overflow-y-auto rounded-3xl surface-card p-5 sm:p-6 space-y-4 shadow-2xl border border-[var(--border-subtle)] text-[var(--text-primary)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Globe className="w-4 h-4 text-[var(--primary-link)]" />
            <span className="text-sm font-semibold">Live Problem Platforms</span>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1 bg-[var(--bg-elevated)] p-1 rounded-full border border-[var(--border-subtle)] text-xs">
              <button
                type="button"
                onClick={() => {
                  setPlatformTab('codeforces');
                  setCfError('');
                }}
                className={`px-3 py-1 rounded-full font-medium transition-colors ${
                  platformTab === 'codeforces'
                    ? 'bg-[var(--primary)] text-[var(--primary-ink)] font-semibold'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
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
                    ? 'bg-[var(--primary)] text-[var(--primary-ink)] font-semibold'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                LeetCode URL Import
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              title="Close"
              className="p-2 rounded-full bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[var(--text-secondary)]"
            >
              <X className="w-4 h-4" />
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
                className="px-3.5 py-1.5 rounded-full bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs w-52 focus:outline-none focus:border-[var(--primary)]"
              />

              <button
                type="button"
                onClick={() => loadLiveCodeforces()}
                disabled={cfLoading}
                className="px-4 py-1.5 rounded-full bg-[var(--primary)] text-[var(--primary-ink)] text-xs font-semibold flex items-center gap-1.5 hover:opacity-90"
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
                    className="p-3.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] flex flex-col justify-between gap-2.5"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-2 text-[10px] font-mono">
                        <span className="px-2 py-0.5 rounded-full bg-[var(--accent-red-soft)] dark:bg-[#80C9CB]/25 text-[var(--accent-red-ink)] dark:text-[var(--primary-link)] font-semibold">
                          {p.rating ? `Rating ${p.rating}` : p.difficulty}
                        </span>
                        <span className="text-[var(--text-muted)]">{p.solvedCount.toLocaleString()} solved</span>
                      </div>
                      <div className="text-xs font-semibold line-clamp-1">{p.title}</div>
                      <div className="flex flex-wrap gap-1">
                        {(p.topics || []).slice(0, 3).map((tag) => (
                          <span key={tag} className="px-1.5 py-0.5 rounded bg-[var(--bg-surface)] text-[10px] text-[var(--text-secondary)]">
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
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--primary-link)] hover:underline"
                      >
                        Problem <ExternalLink className="w-3 h-3" />
                      </a>
                      <button
                        type="button"
                        onClick={() => handleImportCodeforces(p)}
                        disabled={importingKey === p.problemKey}
                        className="px-2.5 py-1 rounded-full bg-[var(--primary)] text-[var(--primary-ink)] text-[11px] font-semibold flex items-center gap-1 hover:opacity-90"
                      >
                        <Code2 className="w-3 h-3" />
                        {importingKey === p.problemKey ? 'Importing...' : 'Import & Solve'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {cfContests.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px]">
                <span className="inline-flex items-center gap-1 text-[var(--text-secondary)] font-medium">
                  <Calendar className="w-3.5 h-3.5 text-[var(--primary-link)]" /> Contests:
                </span>
                {cfContests.slice(0, 3).map((c) => (
                  <a
                    key={c.id}
                    href={c.url}
                    target="_blank"
                    rel="noreferrer"
                    className="px-2.5 py-1 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-subtle)] hover:border-[var(--primary)] truncate max-w-[260px]"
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
            <p className="text-[11px] text-[var(--text-secondary)]">
              Uses canonical LeetCode URLs and user-supplied problem notes cleanly without scraping gated endpoints.
            </p>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
              <input
                type="url"
                required
                value={lcUrl}
                onChange={(e) => setLcUrl(e.target.value)}
                placeholder="https://leetcode.com/problems/trapping-rain-water/"
                className="md:col-span-2 px-3.5 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs focus:outline-none focus:border-[var(--primary)]"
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
                className="px-3.5 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs focus:outline-none focus:border-[var(--primary)]"
              />
              <input
                type="text"
                value={lcTopics}
                onChange={(e) => setLcTopics(e.target.value)}
                placeholder="Topics (comma-separated)"
                className="px-3.5 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs focus:outline-none focus:border-[var(--primary)]"
              />
            </div>
            <div className="flex flex-col sm:flex-row gap-2.5">
              <textarea
                rows={2}
                value={lcStatement}
                onChange={(e) => setLcStatement(e.target.value)}
                placeholder="Optional problem notes or constraints to pass into AI Workspace..."
                className="flex-1 p-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs focus:outline-none focus:border-[var(--primary)]"
              />
              <button
                type="submit"
                disabled={lcSubmitting}
                className="px-5 py-2.5 rounded-full bg-[var(--primary)] text-[var(--primary-ink)] text-xs font-semibold self-end hover:opacity-90"
              >
                {lcSubmitting ? 'Importing...' : 'Add & Solve'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
