import React, { useState, useEffect, useRef } from 'react';
import {
  Play,
  Pause,
  RotateCcw,
  ArrowRight,
  Sparkles,
  GitBranch,
  Database,
  Code2,
  ShieldCheck,
  Eye,
  Zap,
  Globe,
  CheckCircle2,
  Lock,
} from 'lucide-react';
import BrandLogo from './BrandLogo';
import { PageHolidayTrack } from './Holiday3DScene';

const TOTAL_SECONDS = 60;

const CHAPTERS = [
  {
    id: 'swarm',
    num: '01',
    title: 'LangGraph Swarm',
    subtitle: '9-Node Adaptive Routing & Live SSE Tokens',
    start: 0,
    end: 15,
    nodes: [
      { id: 'guard', label: 'inputGuardrail', ms: '1ms', activeAt: 0.5 },
      { id: 'intent', label: 'intentClassifier', ms: '38ms', activeAt: 2.2 },
      { id: 'plan', label: 'queryPlanner', ms: '42ms', activeAt: 4.0 },
      { id: 'ret', label: 'retrievalAgent || codeAnalyzer', ms: '64ms', activeAt: 6.2 },
      { id: 'solve', label: 'problemSolver', ms: '180ms', activeAt: 9.0 },
      { id: 'synth', label: 'synthesizer + citations', ms: '24ms', activeAt: 11.8 },
    ],
    streamResponse:
      'Comparing Dijkstra vs Bellman-Ford:\n• Dijkstra runs in O((V + E) log V) using a min-heap for non-negative edge weights.\n• Bellman-Ford runs in O(V × E), relaxes all edges V - 1 times, and detects negative cycles.\n\nGrounded sources: [dsa.pdf §7.4] [graph-notes:shortest-path]',
  },
  {
    id: 'rag',
    num: '02',
    title: 'Hybrid pgvector RAG',
    subtitle: 'Cosine HNSW + tsvector GIN + RRF (k=60)',
    start: 15,
    end: 30,
    chunks: [
      {
        title: 'dsa.pdf · Ch.7 Shortest Paths',
        source: 'shared · pgvector HNSW (768d)',
        score: '0.964',
        snippet: 'Priority queue greedy invariant holds only when every edge weight w(u, v) >= 0...',
        revealAt: 17.0,
      },
      {
        title: 'my-templates/dijkstra_cpp17.cpp',
        source: 'private · owner_user_id isolated',
        score: '0.941',
        snippet: 'priority_queue<pair<long long,int>, vector<...>, greater<>> pq; // overflow-safe 64-bit',
        revealAt: 20.5,
      },
      {
        title: 'github/dsa-agent/bellman_ford.py',
        source: 'private · GitHub Repo Connector',
        score: '0.918',
        snippet: 'for _ in range(n - 1): relax every directed edge (u, v, w) in O(V * E)...',
        revealAt: 24.0,
      },
    ],
  },
  {
    id: 'workspace',
    num: '03',
    title: '3-Column IDE & Platforms',
    subtitle: 'Live Codeforces Import, Big-O Analysis & Docker Sandbox',
    start: 30,
    end: 45,
    codeLines: [
      'def solve(nums, target):',
      '    seen = {}  # O(N) single-pass index lookup',
      '    for i, x in enumerate(nums):',
      '        need = target - x',
      '        if need in seen:',
      '            return [seen[need], i]',
      '        seen[x] = i',
      '    return []',
    ],
    tests: [
      { name: 'Case #1 · Standard match', latency: '4ms', passAt: 37.5 },
      { name: 'Case #2 · Negative integers & zero', latency: '3ms', passAt: 39.2 },
      { name: 'Case #3 · Duplicate pair boundary', latency: '5ms', passAt: 41.0 },
    ],
  },
  {
    id: 'vision',
    num: '04',
    title: 'Vision & SM-2 Drills',
    subtitle: 'Whiteboard Extraction, Anti-Spoiler Slices & Spaced Repetition',
    start: 45,
    end: 60,
    extracted: [
      'Detected: Weighted Directed Acyclic Graph (6 nodes)',
      'Constraints: 1 <= N <= 10^5, 0 <= w_i <= 10^9 (64-bit)',
      'Hint 1/3: Maintain dist[v] invariant across topological order...',
    ],
    drillQuestion: 'Why does standard Dijkstra fail when negative-weight edges exist?',
    drillAnswer: 'A settled vertex may still receive a shorter indirect path later.',
  },
];

function formatClock(sec) {
  const clamped = Math.max(0, Math.min(TOTAL_SECONDS, Math.floor(sec)));
  const mins = Math.floor(clamped / 60);
  const rem = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export default function LandingPage({ onSignIn, onSignUp }) {
  const [elapsed, setElapsed] = useState(0);
  const [playing, setPlaying] = useState(true);
  const rafRef = useRef(null);
  const lastTsRef = useRef(null);

  useEffect(() => {
    if (!playing) {
      lastTsRef.current = null;
      return undefined;
    }

    const tick = (now) => {
      if (lastTsRef.current !== null) {
        const dt = (now - lastTsRef.current) / 1000;
        setElapsed((prev) => {
          const next = prev + dt;
          return next >= TOTAL_SECONDS ? 0 : next;
        });
      }
      lastTsRef.current = now;
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      lastTsRef.current = null;
    };
  }, [playing]);

  const activeIdx = CHAPTERS.findIndex((c) => elapsed >= c.start && elapsed < c.end);
  const chapterIndex = activeIdx >= 0 ? activeIdx : 0;
  const chapter = CHAPTERS[chapterIndex];
  const progressPct = Math.min(100, Math.max(0, (elapsed / TOTAL_SECONDS) * 100));
  const chapterLocal = elapsed - chapter.start;

  const handleSeek = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    setElapsed(ratio * TOTAL_SECONDS);
  };

  const jumpToChapter = (startSec) => {
    setElapsed(startSec + 0.1);
    setPlaying(true);
  };

  // Typing slice for Chapter 1
  const streamText =
    chapter.id === 'swarm'
      ? chapter.streamResponse.slice(
          0,
          Math.floor(Math.max(0, chapterLocal - 3.0) * 32)
        )
      : '';

  // Typing lines for Chapter 3
  const visibleCodeCount =
    chapter.id === 'workspace'
      ? Math.min(chapter.codeLines.length, Math.floor(chapterLocal * 1.4) + 2)
      : 0;

  return (
    <>
      <PageHolidayTrack page="landing" />
      <div className="w-full max-w-[1440px] mx-auto px-3 sm:px-6 lg:px-8 pt-6 sm:pt-10 pb-16 space-y-10 sm:space-y-14 text-[var(--text-primary)] relative z-10">
        {/* Hero Header (Antigravity / Gemini Editorial Style) */}
        <section className="text-center max-w-3xl mx-auto space-y-4 sm:space-y-5">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[var(--accent-red-soft)] dark:bg-[#80C9CB]/15 border border-[var(--accent-red)]/30 dark:border-[#80C9CB]/35 text-[11px] sm:text-xs font-medium text-[var(--accent-red-ink)] dark:text-[#80C9CB]">
            <Sparkles className="w-3.5 h-3.5 shrink-0" />
            <span>9-Node LangGraph Swarm • PostgreSQL pgvector RAG • MCP Studio</span>
          </div>

          <h1 className="text-3xl sm:text-5xl lg:text-6xl font-semibold tracking-tight leading-[1.08] text-[var(--text-primary)]">
            Algorithmic clarity,{' '}
            <span className="text-[var(--primary-link)]">engineered end to end.</span>
          </h1>

          <p className="text-sm sm:text-base text-[var(--text-secondary)] max-w-2xl mx-auto leading-relaxed">
            Grounded multi-agent DSA problem solving, tenant-isolated hybrid retrieval, live Codeforces import, and isolated validation. Sign in to launch your personal studio.
          </p>

          <div className="flex flex-wrap items-center justify-center gap-2.5 sm:gap-3 pt-1">
            <button
              type="button"
              onClick={onSignUp}
              className="px-5 sm:px-6 py-2.5 sm:py-3 rounded-full bg-[var(--primary)] text-[var(--primary-ink)] hover:opacity-90 text-xs sm:text-sm font-semibold inline-flex items-center gap-2 shadow-sm transition-opacity"
            >
              <span>Get started</span>
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onSignIn}
              className="px-5 sm:px-6 py-2.5 sm:py-3 rounded-full bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs sm:text-sm font-semibold text-[var(--text-primary)] inline-flex items-center gap-2 transition-colors"
            >
              <Lock className="w-3.5 h-3.5 text-[var(--primary-link)]" />
              <span>Sign in</span>
            </button>
          </div>
        </section>

        {/* 60-Second Continuous Video-Rendering Showcase Stage */}
        <section aria-label="60-second platform walkthrough" className="max-w-5xl mx-auto">
          <div className="rounded-2xl sm:rounded-3xl surface-card border border-[var(--border-subtle)] shadow-2xl overflow-hidden">
            {/* Showcase Chrome Header */}
            <div className="px-4 sm:px-5 py-3 bg-[var(--bg-elevated)] border-b border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="w-2.5 h-2.5 rounded-full bg-[var(--accent-red)] dark:bg-[#DF7E84]" />
                  <span className="w-2.5 h-2.5 rounded-full bg-[var(--accent-gold)] dark:bg-[#E6C77A]" />
                  <span className="w-2.5 h-2.5 rounded-full bg-[var(--primary)] dark:bg-[#80C9CB]" />
                </div>
                <BrandLogo size={20} className="shrink-0" />
                <span className="text-xs font-semibold truncate">
                  DSA Studio — 60s Product Walkthrough
                </span>
              </div>

              <div className="flex items-center gap-2 text-[11px] font-mono">
                <span className="px-2.5 py-0.5 rounded-full bg-[var(--primary-soft)] text-[var(--primary-link)] font-semibold">
                  {chapter.num} · {chapter.title}
                </span>
                <span className="text-[var(--text-muted)]">
                  {formatClock(elapsed)} / 01:00
                </span>
              </div>
            </div>

            {/* Live Rendering Video Canvas Area */}
            <div className="p-4 sm:p-6 lg:p-7 min-h-[360px] sm:min-h-[410px] bg-[var(--bg-canvas)]/70 flex flex-col justify-between gap-5 transition-colors">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-mono uppercase tracking-wider text-[var(--primary-link)]">
                    Scene {chapter.num} of 04
                  </div>
                  <h2 className="text-lg sm:text-xl font-semibold text-[var(--text-primary)]">
                    {chapter.subtitle}
                  </h2>
                </div>
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[11px] font-mono text-[var(--text-secondary)] self-start">
                  <span className={`w-2 h-2 rounded-full ${playing ? 'bg-[var(--accent-red)] dark:bg-[#80C9CB] animate-pulse' : 'bg-[var(--text-muted)]'}`} />
                  {playing ? 'LIVE RENDER' : 'PAUSED'}
                </div>
              </div>

              {/* SCENE 1: 9-Node LangGraph Swarm + SSE Stream */}
              {chapter.id === 'swarm' && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch flex-1">
                  <div className="lg:col-span-5 rounded-2xl surface-card p-3.5 space-y-2">
                    <div className="text-[10px] font-mono uppercase tracking-wider text-[var(--text-muted)] mb-1">
                      Execution Trace (StateGraph)
                    </div>
                    {chapter.nodes.map((node) => {
                      const active = elapsed >= node.activeAt;
                      return (
                        <div
                          key={node.id}
                          className={`px-3 py-2 rounded-xl border text-xs font-mono flex items-center justify-between transition-all duration-300 ${
                            active
                              ? 'bg-[var(--primary-soft)] border-[var(--primary)]/50 text-[var(--text-primary)] translate-x-0.5'
                              : 'bg-[var(--bg-elevated)] border-[var(--border-subtle)] text-[var(--text-muted)] opacity-60'
                          }`}
                        >
                          <span className="truncate">{node.label}</span>
                          <span className="text-[10px] text-[var(--primary-link)] shrink-0 ml-2">
                            {active ? node.ms : 'queued'}
                          </span>
                        </div>
                      );
                    })}
                  </div>

                  <div className="lg:col-span-7 rounded-2xl bg-[var(--code-bg)] border border-[var(--border-subtle)] p-4 flex flex-col justify-between text-[#EEF2F2] font-mono text-xs">
                    <div className="space-y-3">
                      <div className="flex items-center justify-between text-[10px] text-white/60 border-b border-white/10 pb-2">
                        <span>POST /api/v1/chat/stream (SSE)</span>
                        <span className="text-[#80C9CB]">dual-compare: Dijkstra vs Bellman-Ford</span>
                      </div>
                      <pre className="whitespace-pre-wrap leading-relaxed text-[11px] sm:text-xs font-mono text-[#EEF2F2]">
                        {streamText || 'Routing query through inputGuardrail...'}
                        <span className="inline-block w-1.5 h-3.5 bg-[#7DC49D] dark:bg-[#80C9CB] ml-0.5 animate-pulse align-middle" />
                      </pre>
                    </div>
                    <div className="pt-3 mt-3 border-t border-white/10 flex flex-wrap gap-1.5 text-[10px]">
                      <span className="px-2 py-0.5 rounded-full bg-white/10">[dsa.pdf §7.4]</span>
                      <span className="px-2 py-0.5 rounded-full bg-white/10">Guardrail: verified</span>
                      <span className="px-2 py-0.5 rounded-full bg-white/10">Semantic Cache ready</span>
                    </div>
                  </div>
                </div>
              )}

              {/* SCENE 2: Hybrid pgvector + Lexical RRF */}
              {chapter.id === 'rag' && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 flex-1">
                  <div className="lg:col-span-4 rounded-2xl surface-card p-4 space-y-3 flex flex-col justify-between">
                    <div className="space-y-2.5">
                      <div className="text-[10px] font-mono uppercase tracking-wider text-[var(--text-muted)]">
                        Dual Retrieval Fusion
                      </div>
                      {[
                        { label: 'HNSW Cosine (768d)', pct: Math.min(100, Math.max(20, ((elapsed - 15) / 8) * 100)) },
                        { label: 'tsvector GIN Lexical', pct: Math.min(100, Math.max(15, ((elapsed - 16) / 8) * 100)) },
                        { label: 'RRF Fusion (k=60) + Rerank', pct: Math.min(100, Math.max(10, ((elapsed - 18) / 8) * 100)) },
                      ].map((bar) => (
                        <div key={bar.label} className="space-y-1">
                          <div className="flex justify-between text-[11px]">
                            <span className="font-medium">{bar.label}</span>
                            <span className="font-mono text-[var(--primary-link)]">{Math.round(bar.pct)}%</span>
                          </div>
                          <div className="h-2 rounded-full bg-[var(--bg-elevated)] overflow-hidden">
                            <div
                              className="h-full rounded-full bg-[var(--primary)] transition-all duration-200"
                              style={{ width: `${bar.pct}%` }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                    <div className="p-2.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[11px] font-mono text-[var(--text-secondary)]">
                      WHERE (visibility = &apos;shared&apos; OR owner_user_id = $userId)
                    </div>
                  </div>

                  <div className="lg:col-span-8 space-y-2.5">
                    {chapter.chunks.map((chunk) => {
                      const shown = elapsed >= chunk.revealAt;
                      return (
                        <div
                          key={chunk.title}
                          className={`p-3.5 rounded-2xl surface-card border transition-all duration-500 ${
                            shown
                              ? 'opacity-100 translate-y-0 border-[var(--primary)]/45'
                              : 'opacity-40 translate-y-1 border-[var(--border-subtle)]'
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                            <span className="text-xs font-semibold text-[var(--text-primary)]">{chunk.title}</span>
                            <div className="flex items-center gap-2 text-[10px] font-mono">
                              <span className="px-2 py-0.5 rounded-full bg-[var(--bg-elevated)] text-[var(--text-secondary)]">
                                {chunk.source}
                              </span>
                              <span className="px-2 py-0.5 rounded-full bg-[var(--primary-soft)] text-[var(--primary-link)] font-semibold">
                                score {chunk.score}
                              </span>
                            </div>
                          </div>
                          <p className="text-[11px] font-mono text-[var(--text-secondary)] truncate">{chunk.snippet}</p>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* SCENE 3: 3-Column IDE + Live Codeforces + Sandbox */}
              {chapter.id === 'workspace' && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 flex-1">
                  <div className="lg:col-span-6 rounded-2xl bg-[var(--code-bg)] border border-[var(--border-subtle)] p-3.5 font-mono text-xs text-[#EEF2F2] space-y-2">
                    <div className="flex items-center justify-between text-[10px] text-white/65 border-b border-white/10 pb-1.5">
                      <span>Code (Python 3) · Two Sum / Codeforces 2295E</span>
                      <span className="text-[#7DC49D] dark:text-[#80C9CB]">Docker Sandbox</span>
                    </div>
                    <pre className="text-[11px] leading-relaxed overflow-x-auto">
                      {chapter.codeLines.slice(0, visibleCodeCount).join('\n')}
                    </pre>
                  </div>

                  <div className="lg:col-span-3 rounded-2xl surface-card p-3.5 space-y-2.5">
                    <div className="text-[10px] font-mono uppercase tracking-wider text-[var(--primary-link)]">
                      Validation & Complexity
                    </div>
                    <div className="flex flex-wrap gap-1.5 text-[10px] font-mono">
                      <span className="px-2 py-0.5 rounded-full bg-[var(--bg-elevated)]">Time: O(N)</span>
                      <span className="px-2 py-0.5 rounded-full bg-[var(--bg-elevated)]">Space: O(N)</span>
                    </div>
                    <div className="space-y-1.5">
                      {chapter.tests.map((t) => {
                        const passed = elapsed >= t.passAt;
                        return (
                          <div
                            key={t.name}
                            className="p-2 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[10px] font-mono flex items-center justify-between gap-1"
                          >
                            <span className="truncate">{t.name}</span>
                            <span className={passed ? 'text-[var(--primary-link)] font-semibold shrink-0' : 'text-[var(--text-muted)] shrink-0'}>
                              {passed ? `PASS (${t.latency})` : 'RUN...'}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  <div className="lg:col-span-3 rounded-2xl surface-card p-3.5 space-y-2">
                    <div className="text-[10px] font-mono uppercase tracking-wider text-[var(--primary-link)] flex items-center gap-1">
                      <Globe className="w-3 h-3" /> Live Platforms
                    </div>
                    {[
                      { title: '2295E: Division Path', tag: 'dp · graphs' },
                      { title: '2295C: Tedious Problem', tag: 'dp · greedy' },
                      { title: 'Trapping Rain Water', tag: 'leetcode url' },
                    ].map((item) => (
                      <div key={item.title} className="p-2 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] space-y-1">
                        <div className="text-[11px] font-semibold truncate">{item.title}</div>
                        <div className="text-[10px] text-[var(--text-muted)]">{item.tag}</div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* SCENE 4: Multimodal Vision + SM-2 Drills */}
              {chapter.id === 'vision' && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 flex-1">
                  <div className="lg:col-span-6 rounded-2xl surface-card p-4 space-y-3 relative overflow-hidden">
                    <div className="flex items-center justify-between text-xs font-semibold">
                      <span className="inline-flex items-center gap-1.5 text-[var(--primary-link)]">
                        <Eye className="w-4 h-4" /> Whiteboard Graph Scan (Vision RAG)
                      </span>
                      <span className="text-[10px] font-mono text-[var(--text-muted)]">PNG / Ctrl+V</span>
                    </div>
                    {/* Schematic Graph Preview with Animated Laser Scan */}
                    <div className="relative h-28 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] flex items-center justify-center overflow-hidden">
                      <svg viewBox="0 0 260 80" className="w-56 h-20">
                        <line x1="45" y1="40" x2="115" y2="20" stroke="currentColor" className="text-[var(--text-muted)]" strokeWidth="1.5" />
                        <line x1="45" y1="40" x2="115" y2="62" stroke="currentColor" className="text-[var(--text-muted)]" strokeWidth="1.5" />
                        <line x1="115" y1="20" x2="205" y2="40" stroke="currentColor" className="text-[var(--primary-link)]" strokeWidth="2" />
                        <line x1="115" y1="62" x2="205" y2="40" stroke="currentColor" className="text-[var(--text-muted)]" strokeWidth="1.5" />
                        <circle cx="45" cy="40" r="11" className="fill-[var(--primary)]" />
                        <circle cx="115" cy="20" r="11" className="fill-[var(--accent-gold)] dark:fill-[#80C9CB]" />
                        <circle cx="115" cy="62" r="11" className="fill-[var(--bg-surface)] stroke-[var(--border-subtle)]" strokeWidth="1.5" />
                        <circle cx="205" cy="40" r="11" className="fill-[var(--accent-red)] dark:fill-[#80C9CB]" />
                      </svg>
                      <div
                        className="absolute inset-x-0 h-0.5 bg-[var(--primary-link)] shadow-sm transition-all duration-150"
                        style={{ top: `${((elapsed - 45) * 28) % 100}%` }}
                      />
                    </div>
                    <div className="space-y-1">
                      {chapter.extracted.map((line, i) => (
                        <div key={i} className="text-[11px] font-mono text-[var(--text-secondary)]">
                          • {line}
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="lg:col-span-6 rounded-2xl surface-card p-4 space-y-3 flex flex-col justify-between">
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between text-xs font-semibold">
                        <span className="inline-flex items-center gap-1.5 text-[var(--primary-link)]">
                          <Zap className="w-4 h-4" /> Daily SM-2 Spaced-Repetition Drill
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-[var(--accent-red-soft)] dark:bg-[#80C9CB]/20 text-[var(--accent-red-ink)] dark:text-[#80C9CB] text-[10px] font-mono">
                          Quality Score: 5/5
                        </span>
                      </div>
                      <p className="text-xs font-medium text-[var(--text-primary)]">{chapter.drillQuestion}</p>
                      <div className="p-3 rounded-xl bg-[var(--primary-soft)] border border-[var(--primary)]/50 text-xs flex items-center gap-2">
                        <CheckCircle2 className="w-4 h-4 text-[var(--primary-link)] shrink-0" />
                        <span>{chapter.drillAnswer}</span>
                      </div>
                    </div>
                    <div className="text-[11px] text-[var(--text-secondary)] pt-2 border-t border-[var(--border-subtle)]">
                      Next interval scheduled cleanly via SM-2 learner memory + recurring bug taxonomy.
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* 60-Second Video Transport & Chapter Controls */}
            <div className="px-4 sm:px-5 py-3 bg-[var(--bg-elevated)] border-t border-[var(--border-subtle)] space-y-2.5">
              {/* Clickable Progress Track */}
              <div
                role="slider"
                tabIndex={0}
                aria-label="Walkthrough timeline scrubber"
                aria-valuemin={0}
                aria-valuemax={TOTAL_SECONDS}
                aria-valuenow={Math.round(elapsed)}
                onClick={handleSeek}
                className="w-full h-1.5 rounded-full bg-[var(--bg-muted-surface)] dark:bg-[#1C2223] cursor-pointer overflow-hidden"
              >
                <div
                  className="h-full rounded-full bg-[var(--primary)] transition-[width] duration-100"
                  style={{ width: `${progressPct}%` }}
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setPlaying((p) => !p)}
                    aria-label={playing ? 'Pause walkthrough' : 'Play walkthrough'}
                    className="px-3 py-1 rounded-full bg-[var(--primary)] text-[var(--primary-ink)] text-xs font-semibold inline-flex items-center gap-1.5 hover:opacity-90"
                  >
                    {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                    <span>{playing ? 'Pause' : 'Play'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setElapsed(0);
                      setPlaying(true);
                    }}
                    aria-label="Replay walkthrough"
                    title="Replay from 00:00"
                    className="p-1.5 rounded-full bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {CHAPTERS.map((chap, i) => (
                    <button
                      key={chap.id}
                      type="button"
                      onClick={() => jumpToChapter(chap.start)}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-medium transition-colors ${
                        i === chapterIndex
                          ? 'bg-[var(--primary)] text-[var(--primary-ink)] font-semibold'
                          : 'bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {chap.num} {chap.title}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 3 Clean Engineering Pillars */}
        <section className="max-w-5xl mx-auto grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="surface-card rounded-2xl p-5 space-y-2 shadow-2xs">
            <GitBranch className="w-5 h-5 text-[var(--primary-link)]" />
            <h3 className="text-sm font-semibold">9-Node LangGraph Swarm</h3>
            <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
              Typed StateGraph with pre-LLM jailbreak guardrails, multimodal vision parsing, parallel retrieval + bug analysis, and verified citations.
            </p>
          </div>
          <div className="surface-card rounded-2xl p-5 space-y-2 shadow-2xs">
            <Database className="w-5 h-5 text-[var(--primary-link)]" />
            <h3 className="text-sm font-semibold">Tenant-Isolated Hybrid RAG</h3>
            <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
              PostgreSQL 16 + pgvector HNSW cosine search fused with GIN lexical ranking across seed PDFs, private study notes, and GitHub DSA repos.
            </p>
          </div>
          <div className="surface-card rounded-2xl p-5 space-y-2 shadow-2xs">
            <div className="flex items-center gap-2 text-[var(--primary-link)]">
              <Code2 className="w-5 h-5" />
              <ShieldCheck className="w-4 h-4" />
            </div>
            <h3 className="text-sm font-semibold">Live Platforms & Sandbox</h3>
            <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
              Import live Codeforces problems or canonical LeetCode URLs, slice editorials safely, and validate C++, Java, Python, or JavaScript cleanly.
            </p>
          </div>
        </section>

        {/* Bottom Sign-In / Sign-Up Gate Callout */}
        <section className="max-w-5xl mx-auto surface-card rounded-3xl p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-sm">
          <div className="space-y-1">
            <h2 className="text-lg sm:text-xl font-semibold">Sign in or create an account to launch DSA Studio</h2>
            <p className="text-xs sm:text-sm text-[var(--text-secondary)]">
              Private RAG notes, saved conversation threads, SM-2 mastery profiles, and workspace tools are isolated per account.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onSignIn}
              className="px-4 py-2 rounded-full bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] border border-[var(--border-subtle)] text-xs font-semibold transition-colors"
            >
              Sign in
            </button>
            <button
              type="button"
              onClick={onSignUp}
              className="px-5 py-2 rounded-full bg-[var(--primary)] text-[var(--primary-ink)] hover:opacity-90 text-xs font-semibold inline-flex items-center gap-1.5 transition-opacity"
            >
              <span>Create account</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </section>
      </div>
    </>
  );
}
