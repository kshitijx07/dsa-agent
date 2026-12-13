import React, { useState, useEffect, useRef } from 'react';
import {
  RefreshCw,
  Globe,
  ExternalLink,
  Code2,
  Calendar,
  FileUp,
  Lock,
  Trash2,
  MessageSquare,
} from 'lucide-react';
import PinterestCard from './PinterestCard';
import {
  fetchCodeforcesProblemsRequest,
  fetchCodeforcesContestsRequest,
  importPlatformProblemRequest,
  listNotesRequest,
  uploadNoteRequest,
  deleteNoteRequest,
} from '../utils/apiClient';

const CF_TAGS = ['', 'dp', 'graphs', 'trees', 'binary search', 'greedy', 'two pointers', 'math', 'data structures'];

function readFileAsBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      const commaIdx = dataUrl.indexOf(',');
      resolve(commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl);
    };
    reader.onerror = () => reject(new Error('Could not read file.'));
    reader.readAsDataURL(file);
  });
}

export default function KnowledgeExplorer({
  cards = [],
  user = null,
  onOpenAuth,
  onSelectCard,
  onAnalyzeCode,
  onOpenProblemInWorkspace,
  onRefreshStats,
  onAskTopic,
}) {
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

  // User-Scoped Private Notes ("Bring Your Own Notes") RAG State
  const [privateNotes, setPrivateNotes] = useState([]);
  const [noteUploading, setNoteUploading] = useState(false);
  const [noteError, setNoteError] = useState('');
  const noteFileInputRef = useRef(null);

  const loadPersonalNotes = async () => {
    if (!user) {
      setPrivateNotes([]);
      return;
    }
    try {
      const data = await listNotesRequest();
      setPrivateNotes(data.notes || []);
    } catch {
      // non-fatal
    }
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
    loadLiveCodeforces('dp');
  }, []);

  useEffect(() => {
    loadPersonalNotes();
  }, [user]);

  const handleUploadPersonalNote = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 2.5 * 1024 * 1024) {
      setNoteError('File size must be under 2.5 MB.');
      return;
    }
    setNoteUploading(true);
    setNoteError('');
    try {
      const ext = file.name.split('.').pop()?.toLowerCase() || '';
      const payload = { fileName: file.name, title: file.name };
      if (ext === 'pdf') {
        payload.contentBase64 = await readFileAsBase64(file);
      } else {
        payload.contentText = await file.text();
      }
      await uploadNoteRequest(payload);
      await loadPersonalNotes();
      onRefreshStats?.();
    } catch (err) {
      setNoteError(err.message || 'Note upload failed.');
    } finally {
      setNoteUploading(false);
    }
  };

  const handleDeletePersonalNote = async (documentId) => {
    try {
      await deleteNoteRequest(documentId);
      setPrivateNotes((prev) => prev.filter((n) => n.id !== documentId));
      onRefreshStats?.();
    } catch (err) {
      setNoteError(err.message || 'Could not remove note.');
    }
  };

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

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-5 text-[var(--text-primary)]">
      {/* Live Coding Platforms Panel (Codeforces Official API + Legal LeetCode URL Import) */}
      <div className="surface-card rounded-2xl p-5 space-y-4 shadow-2xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Globe className="w-4 h-4 text-[var(--primary-link)]" />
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
                  ? 'bg-[#80C9CB] text-[#162122] font-semibold'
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
                  ? 'bg-[#80C9CB] text-[#162122] font-semibold'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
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
                className="px-4 py-1.5 rounded-full bg-[#80C9CB] text-[#162122] text-xs font-semibold flex items-center gap-1.5 hover:opacity-90"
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
                        <span className="px-2 py-0.5 rounded-full bg-[#80C9CB]/25 text-[var(--primary-link)] font-semibold">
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
                        onClick={() => handleImportAndSolve(p)}
                        disabled={importingKey === p.problemKey}
                        className="px-2.5 py-1 rounded-full bg-[#80C9CB] text-[#162122] text-[11px] font-semibold flex items-center gap-1 hover:opacity-90"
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
                <span className="inline-flex items-center gap-1 text-[var(--text-secondary)] font-medium">
                  <Calendar className="w-3.5 h-3.5 text-[var(--primary-link)]" /> Contests:
                </span>
                {cfContests.slice(0, 3).map((c) => (
                  <a
                    key={c.id}
                    href={c.url}
                    target="_blank"
                    rel="noreferrer"
                    className="px-2.5 py-1 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-subtle)] hover:border-[#80C9CB] truncate max-w-[260px]"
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
                className="px-5 py-2.5 rounded-full bg-[#80C9CB] text-[#162122] text-xs font-semibold self-end hover:opacity-90"
              >
                {lcSubmitting ? 'Importing...' : 'Add & Solve'}
              </button>
            </div>
          </form>
        )}
      </div>

      {/* User-Scoped Bring Your Own Notes (Private RAG) */}
      <div className="surface-card rounded-2xl p-5 space-y-3 shadow-2xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Lock className="w-4 h-4 text-[var(--primary-link)]" />
            <span className="text-sm font-semibold">My Study Notes (Private RAG)</span>
            <span className="text-[11px] text-[var(--text-muted)]">PDF, Markdown, C++, Python, Java, JS</span>
          </div>

          {user ? (
            <div>
              <input
                ref={noteFileInputRef}
                type="file"
                accept=".pdf,.md,.txt,.cpp,.cc,.h,.py,.java,.js,.ts"
                onChange={handleUploadPersonalNote}
                className="hidden"
              />
              <button
                type="button"
                disabled={noteUploading}
                onClick={() => noteFileInputRef.current?.click()}
                className="px-4 py-1.5 rounded-full bg-[#80C9CB] text-[#162122] text-xs font-semibold inline-flex items-center gap-1.5 hover:opacity-90"
              >
                <FileUp className="w-3.5 h-3.5" />
                {noteUploading ? 'Indexing...' : 'Upload Note'}
              </button>
            </div>
          ) : (
            onOpenAuth && (
              <button
                type="button"
                onClick={() => onOpenAuth('login')}
                className="px-3.5 py-1.5 rounded-full bg-[#80C9CB] text-[#162122] text-xs font-semibold hover:opacity-90"
              >
                Sign in to Upload
              </button>
            )
          )}
        </div>

        {noteError && (
          <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-600 dark:text-rose-300">
            {noteError}
          </div>
        )}

        {user && privateNotes.length === 0 && !noteUploading && (
          <p className="text-xs text-[var(--text-secondary)]">
            Upload your personal cheat sheets or templates. They are indexed strictly under your account and queried automatically alongside the shared DSA corpus.
          </p>
        )}

        {privateNotes.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {privateNotes.map((note) => (
              <div
                key={note.id || note.externalId}
                className="p-3 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="text-xs font-semibold truncate">{note.title}</div>
                  <div className="text-[10px] font-mono text-[var(--text-muted)]">
                    {note.language || 'note'} • {note.chunkCount || 0} chunks
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {onAskTopic && (
                    <button
                      type="button"
                      onClick={() => onAskTopic(`Summarize key points and templates from my study note "${note.title}"`)}
                      title="Ask about this note"
                      className="p-1.5 rounded-full hover:bg-[var(--bg-hover)] text-[var(--primary-link)]"
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleDeletePersonalNote(note.id || note.externalId)}
                    title="Remove note"
                    className="p-1.5 rounded-full hover:bg-rose-500/15 text-[var(--text-muted)] hover:text-rose-500"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Knowledge Cards */}
      <div className="masonry-grid">
        {cards.map((card) => (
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
