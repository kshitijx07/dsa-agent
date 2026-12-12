import React, { useState, useEffect } from 'react';
import { Database, Search, RefreshCw, Layers, CheckCircle2, ShieldAlert } from 'lucide-react';
import PinterestCard from './PinterestCard';
import { authFetch } from '../utils/apiClient';

export default function KnowledgeExplorer({ cards = [], stats = {}, user = null, onOpenAuth, onSelectCard, onAskTopic }) {
  const [searchQuery, setSearchQuery] = useState('');
  const [hybridMode, setHybridMode] = useState('hybrid');
  const [searchResults, setSearchResults] = useState([]);
  const [jobs, setJobs] = useState([]);
  const [sourceType, setSourceType] = useState('codeforces');
  const [sourceUri, setSourceUri] = useState('https://codeforces.com/api/problemset.problems');
  const [syncLoading, setSyncLoading] = useState(false);
  const [syncFeedback, setSyncFeedback] = useState(null);

  const loadJobs = () => {
    authFetch('/api/v1/ingestion/jobs')
      .then((r) => (r.ok ? r.json() : { jobs: [] }))
      .then((d) => setJobs(d.jobs || []))
      .catch(() => {});
  };

  useEffect(() => {
    loadJobs();
  }, []);

  const handleHybridSearch = async () => {
    if (!searchQuery.trim()) return;
    const res = await authFetch('/api/v1/mcp/query', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: searchQuery, topK: 5, mode: hybridMode }),
    });
    const data = await res.json();
    setSearchResults(data.matches || []);
  };

  const handleTriggerSync = async () => {
    setSyncLoading(true);
    setSyncFeedback(null);
    try {
      const res = await authFetch('/api/v1/ingestion/sync', {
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
      const data = await res.json();
      if (!res.ok) {
        setSyncFeedback({
          type: 'error',
          message: data.error || 'Admin permission required to queue ingestion jobs.',
          needsAuth: res.status === 401,
        });
        return;
      }
      setSyncFeedback({
        type: 'success',
        message: `Queued ingestion job (${data.job?.job_type || 'incremental'}) via ${stats.queueMode || 'postgresql-local'}.`,
      });
      loadJobs();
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
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6 text-white">
      {/* pgvector Stats + Hybrid Search Bar */}
      <div className="bg-[#0e1017]/95 border border-zinc-800 rounded-3xl p-6 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Database className="w-5 h-5 text-blue-400" />
            <div>
              <h2 className="text-lg font-bold">PostgreSQL + pgvector Hybrid Knowledge Base</h2>
              <p className="text-xs font-mono text-zinc-400">
                Backend: {stats.backend || 'pgvector'} • {stats.totalRecordCount || 0} chunks • {stats.documentsCount || 0} docs • {stats.problemsCount || 0} problems
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <select
              value={hybridMode}
              onChange={(e) => setHybridMode(e.target.value)}
              className="px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-700 text-xs font-mono text-zinc-200"
            >
              <option value="hybrid">Hybrid (pgvector + FTS RRF)</option>
              <option value="dense">Dense Cosine Only</option>
              <option value="lexical">Lexical tsvector Only</option>
            </select>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search indexed DSA concepts or filter cards..."
              className="px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-white w-64"
            />
            <button
              onClick={handleHybridSearch}
              className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-xs font-bold flex items-center gap-1.5"
            >
              <Search className="w-3.5 h-3.5" /> Search
            </button>
          </div>
        </div>

        {searchResults.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2">
            {searchResults.map((hit) => (
              <div key={hit.id || hit.rank} className="p-3.5 rounded-2xl bg-zinc-950 border border-zinc-800 space-y-1.5">
                <div className="flex items-center justify-between text-[10px] font-mono text-blue-400">
                  <span>[{hit.citationId}]</span>
                  <span>RRF: {Number(hit.finalScore || hit.rrfScore || 0).toFixed(4)}</span>
                </div>
                <div className="text-xs font-semibold text-white">{hit.title} {hit.heading ? `— ${hit.heading}` : ''}</div>
                <p className="text-[11px] text-zinc-400 line-clamp-3">{hit.content}</p>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Ingestion Connector Admin */}
      <div className="bg-[#0e1017]/95 border border-zinc-800 rounded-3xl p-6 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold flex items-center gap-2">
              <Layers className="w-4 h-4 text-indigo-400" /> Source Connectors & Ingestion Queue ({stats.queueMode || 'postgresql-local'})
            </h3>
            <p className="text-[11px] text-zinc-400">
              Queue incremental ingestion from PDF, Markdown, Codeforces Public API, or authorized URL datasets.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={sourceType}
              onChange={(e) => setSourceType(e.target.value)}
              className="px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-700 text-xs"
            >
              <option value="codeforces">Codeforces Official API</option>
              <option value="pdf">Seed PDF (docs/dsa.pdf)</option>
              <option value="markdown">Markdown Notes</option>
              <option value="url">Authorized URL</option>
            </select>
            <input
              type="text"
              value={sourceUri}
              onChange={(e) => setSourceUri(e.target.value)}
              className="px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs w-64"
            />
            <button
              onClick={handleTriggerSync}
              disabled={syncLoading}
              className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-bold flex items-center gap-1.5"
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
                ? 'bg-rose-500/10 border-rose-500/30 text-rose-300'
                : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
            }`}
          >
            <span className="flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 shrink-0" />
              {syncFeedback.message}
              {user && user.role !== 'admin' ? ' (Current role: user — Admin required)' : ''}
            </span>
            {syncFeedback.needsAuth && onOpenAuth && (
              <button
                type="button"
                onClick={onOpenAuth}
                className="px-2.5 py-1 rounded-lg bg-rose-600 text-white font-semibold hover:bg-rose-500"
              >
                Sign In
              </button>
            )}
          </div>
        )}

        {jobs.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
            {jobs.slice(0, 6).map((j) => (
              <div key={j.id} className="p-3 rounded-xl bg-zinc-950 border border-zinc-800 text-[11px] font-mono flex items-center justify-between">
                <span className="truncate">{j.source_key || j.job_type}</span>
                <span className="inline-flex items-center gap-1 text-emerald-400">
                  <CheckCircle2 className="w-3 h-3" /> {j.status}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Preserved Pinterest DSA Knowledge Cards */}
      <div className="masonry-grid">
        {filteredCards.map((card) => (
          <PinterestCard
            key={card.id}
            card={card}
            onSelectCard={onSelectCard}
            onAnalyzeCode={() => {}}
            onAskAboutTopic={onAskTopic}
          />
        ))}
      </div>
    </div>
  );
}
