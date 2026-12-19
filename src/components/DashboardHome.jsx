import React, { useEffect, useState } from 'react';
import {
  Flame,
  Trophy,
  Target,
  Zap,
  ArrowRight,
  MessageSquare,
  Code2,
  Briefcase,
  BookOpen,
  RotateCcw,
  Sparkles,
  Lock,
  Crown,
} from 'lucide-react';
import { getDashboardRequest } from '../utils/apiClient';

function QuotaBar({ label, used, limit, period }) {
  const isUnlimited = limit === null || limit === undefined;
  const pct = isUnlimited || limit === 0 ? (limit === 0 ? 100 : 12) : Math.min(100, Math.round((used / limit) * 100));
  const nearCap = !isUnlimited && limit > 0 && pct >= 80;
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-xs gap-2">
        <span className="text-[var(--text-secondary)] truncate">{label}</span>
        <span className="font-semibold text-[var(--text-primary)] shrink-0">
          {isUnlimited ? `${used} / ∞` : limit === 0 ? 'Locked' : `${used} / ${limit}`}
          {!isUnlimited && limit > 0 && <span className="font-normal text-[var(--text-muted)]"> /{period}</span>}
        </span>
      </div>
      <div className="h-2 rounded-full bg-[var(--bg-elevated)] overflow-hidden">
        <div
          className={`h-full rounded-full transition-all duration-300 ${
            limit === 0 ? 'bg-[var(--border-subtle)]' : nearCap ? 'bg-[var(--accent-red)]' : 'bg-[var(--primary)]'
          }`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

export default function DashboardHome({ user, onNavigate, onSelectCompany }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    getDashboardRequest()
      .then((res) => {
        if (active) {
          setData(res);
          setError('');
        }
      })
      .catch((err) => {
        if (active) setError(err.message || 'Could not load dashboard.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [user?.id, user?.effectivePlan]);

  if (loading) {
    return (
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-8">
        <div className="glass rounded-3xl p-8 text-sm text-[var(--text-secondary)]">Loading your DSA journey…</div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-8">
        <div className="glass rounded-3xl p-6 space-y-3">
          <p className="text-sm text-[var(--accent-red-ink)]">{error || 'Dashboard unavailable.'}</p>
          <button
            type="button"
            onClick={() => onNavigate('chat')}
            className="px-4 py-2 rounded-full bg-[var(--primary)] text-[var(--primary-ink)] text-xs font-semibold"
          >
            Go to Chat Studio
          </button>
        </div>
      </div>
    );
  }

  const u = data.user;
  const s = data.summary;
  const metrics = data.usage?.metrics || {};
  const maxXpDay = Math.max(10, ...(data.activity14d || []).map((d) => d.xp));
  const planBadge = u.role === 'admin' ? 'ADMIN' : u.role === 'mentor' ? 'MENTOR' : String(u.planTier || 'free').toUpperCase();

  return (
    <div className="max-w-[1440px] mx-auto px-3 sm:px-5 lg:px-6 py-5 sm:py-7 space-y-5">
      {/* Hero Banner */}
      <section className="glass rounded-3xl p-5 sm:p-7 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5">
        <div className="space-y-2 max-w-2xl">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[var(--primary-soft)] text-[var(--primary-link)] text-[11px] font-semibold">
              <Crown className="w-3 h-3" /> {planBadge}
            </span>
          </div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[var(--text-primary)]">
            Welcome back, {u.displayHandle || u.name}
          </h1>
          <p className="text-sm text-[var(--text-secondary)]">
            {data.recommendation?.reason || 'Track your DSA progress, company readiness, and daily study limits in one place.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {data.recommendation && (
            <button
              type="button"
              onClick={() => onNavigate(data.recommendation.tab)}
              className="px-4 py-2.5 rounded-full bg-[var(--primary)] text-[var(--primary-ink)] text-xs font-semibold flex items-center gap-1.5 hover:opacity-90"
            >
              <Sparkles className="w-3.5 h-3.5" /> {data.recommendation.cta} <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
          {u.planTier !== 'elite' && u.role !== 'admin' && (
            <button
              type="button"
              onClick={() => onNavigate('plans')}
              className="px-4 py-2.5 rounded-full glass-subtle text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
            >
              Upgrade Plan
            </button>
          )}
        </div>
      </section>

      {/* KPI Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="glass rounded-2xl p-4 space-y-1">
          <div className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
            <Flame className="w-4 h-4 text-[var(--accent-red)]" /> Study Streak
          </div>
          <div className="text-2xl font-bold text-[var(--text-primary)]">{u.streakDays}d</div>
          <div className="text-[11px] text-[var(--text-muted)]">Best: {u.longestStreak} days</div>
        </div>
        <div className="glass rounded-2xl p-4 space-y-1">
          <div className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
            <Zap className="w-4 h-4 text-[var(--accent-gold)]" /> Total XP
          </div>
          <div className="text-2xl font-bold text-[var(--text-primary)]">{u.xpTotal.toLocaleString()}</div>
          <div className="text-[11px] text-[var(--text-muted)]">
            {u.rank ? `Global Rank #${u.rank}` : 'Rank hidden / unranked'}
          </div>
        </div>
        <div className="glass rounded-2xl p-4 space-y-1">
          <div className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
            <Target className="w-4 h-4 text-[var(--primary-link)]" /> Problems Solved
          </div>
          <div className="text-2xl font-bold text-[var(--text-primary)]">{s.problemsSolved}</div>
          <div className="text-[11px] text-[var(--text-muted)]">Topic accuracy: {s.overallAccuracyPct}%</div>
        </div>
        <div className="glass rounded-2xl p-4 space-y-1">
          <div className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
            <RotateCcw className="w-4 h-4 text-[var(--primary-link)]" /> Reviews Due
          </div>
          <div className="text-2xl font-bold text-[var(--text-primary)]">{s.dueReviewsCount}</div>
          <div className="text-[11px] text-[var(--text-muted)]">
            Notes: {s.privateNotesCount}{s.privateNotesLimit !== null ? ` / ${s.privateNotesLimit}` : ''}
          </div>
        </div>
      </section>

      {/* Main 3-Column Bento Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5">
        {/* Left: Activity + Topic Mastery */}
        <div className="lg:col-span-8 space-y-4 sm:space-y-5">
          {/* 14-Day Activity Sparkline */}
          <section className="glass rounded-3xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-[var(--text-primary)]">14-Day Learning Activity</h2>
                <p className="text-xs text-[var(--text-secondary)]">Daily XP from solving, quizzes, coaching &amp; advisor runs</p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('leaderboard')}
                className="text-xs font-semibold text-[var(--primary-link)] hover:underline"
              >
                Leaderboard →
              </button>
            </div>
            <div className="grid grid-cols-14 gap-1.5 items-end h-28 pt-2">
              {(data.activity14d || []).map((day) => {
                const h = day.xp > 0 ? Math.max(14, Math.round((day.xp / maxXpDay) * 100)) : 6;
                return (
                  <div key={day.day} className="flex flex-col items-center gap-1 h-full justify-end" title={`${day.day}: ${day.xp} XP (${day.actions} actions)`}>
                    <div
                      className={`w-full rounded-t-md transition-all ${day.xp > 0 ? 'bg-[var(--primary)]' : 'bg-[var(--bg-elevated)]'}`}
                      style={{ height: `${h}%` }}
                    />
                    <span className="text-[9px] text-[var(--text-muted)] hidden sm:block">{day.label.slice(3)}</span>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Company Readiness Cards */}
          <section className="glass rounded-3xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-[var(--text-primary)]">Company Prep Readiness</h2>
                <p className="text-xs text-[var(--text-secondary)]">Target tracks with training questions, cheat sheets &amp; Advisor agent</p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('prep')}
                className="text-xs font-semibold text-[var(--primary-link)] hover:underline"
              >
                Explore All →
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {(data.companyReadiness || []).slice(0, 4).map((c) => (
                <button
                  key={c.slug}
                  type="button"
                  onClick={() => {
                    onSelectCompany?.(c.slug);
                    onNavigate('prep');
                  }}
                  className="text-left rounded-2xl bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] p-3.5 transition-colors space-y-2 border border-[var(--border-subtle)]/50"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-[var(--text-primary)]">{c.name}</span>
                    <span className="text-[11px] font-semibold text-[var(--primary-link)]">
                      {c.solvedQuestions}/{c.totalQuestions} · {c.readinessPct}%
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-[var(--bg-hover)] overflow-hidden">
                    <div className="h-full rounded-full bg-[var(--primary)]" style={{ width: `${c.readinessPct}%` }} />
                  </div>
                  <p className="text-[11px] text-[var(--text-secondary)] line-clamp-1">{c.tagline}</p>
                </button>
              ))}
            </div>
          </section>

          {/* Topic Mastery */}
          <section className="glass rounded-3xl p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">Topic Mastery</h2>
              {!s.hasAdvancedAnalytics && (
                <button
                  type="button"
                  onClick={() => onNavigate('plans')}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--primary-link)] hover:underline"
                >
                  <Lock className="w-3 h-3" /> Unlock full analytics (Pro)
                </button>
              )}
            </div>
            {(data.topicMastery || []).length === 0 ? (
              <p className="text-xs text-[var(--text-secondary)]">
                Solve a problem in Workspace or ask a question in Chat to build your topic mastery profile.
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {data.topicMastery.map((t) => (
                  <div key={t.topic} className="rounded-xl bg-[var(--bg-elevated)] p-3 space-y-1.5">
                    <div className="flex justify-between text-xs">
                      <span className="font-medium text-[var(--text-primary)] capitalize">{t.topic}</span>
                      <span className="font-semibold text-[var(--text-secondary)]">{t.accuracyPct}% ({t.attempts})</span>
                    </div>
                    <div className="h-1.5 rounded-full bg-[var(--bg-hover)] overflow-hidden">
                      <div
                        className={`h-full rounded-full ${t.accuracyPct < 55 ? 'bg-[var(--accent-red)]' : 'bg-[var(--primary)]'}`}
                        style={{ width: `${Math.max(6, t.accuracyPct)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Right: Quotas + Leaderboard Preview + Quick Launch */}
        <div className="lg:col-span-4 space-y-4 sm:space-y-5">
          {/* Live Usage / Quotas */}
          <section className="glass rounded-3xl p-5 space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">Plan Quotas</h2>
              <button
                type="button"
                onClick={() => onNavigate('plans')}
                className="text-xs font-semibold text-[var(--primary-link)] hover:underline"
              >
                Manage
              </button>
            </div>
            <div className="space-y-3">
              {['chat_messages', 'vision_images', 'coach_runs', 'advisor_runs', 'sandbox_runs', 'github_syncs'].map((k) => {
                const m = metrics[k];
                if (!m) return null;
                return <QuotaBar key={k} label={m.label} used={m.used} limit={m.limit} period={m.period} />;
              })}
            </div>
          </section>

          {/* Global Leaderboard Preview */}
          <section className="glass rounded-3xl p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Trophy className="w-4 h-4 text-[var(--accent-gold)]" />
                <h2 className="text-sm font-semibold text-[var(--text-primary)]">Global Leaders</h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('leaderboard')}
                className="text-xs font-semibold text-[var(--primary-link)] hover:underline"
              >
                Full Ranks →
              </button>
            </div>
            {(data.leaderboardPreview || []).length === 0 ? (
              <p className="text-xs text-[var(--text-secondary)]">Solve your first problem to appear on the leaderboard.</p>
            ) : (
              <ul className="space-y-2">
                {data.leaderboardPreview.map((entry) => (
                  <li
                    key={`${entry.rank}-${entry.handle}`}
                    className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-xs ${
                      entry.isCurrentUser ? 'bg-[var(--primary-soft)] border border-[var(--primary)]/40' : 'bg-[var(--bg-elevated)]'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-bold text-[var(--text-muted)] w-5">#{entry.rank}</span>
                      <span className="font-semibold text-[var(--text-primary)] truncate">{entry.handle}</span>
                      {entry.badge && (
                        <span className="px-1.5 py-0.5 rounded-full bg-[var(--bg-hover)] text-[9px] font-bold uppercase text-[var(--primary-link)]">
                          {entry.badge}
                        </span>
                      )}
                    </div>
                    <span className="font-semibold text-[var(--text-primary)] shrink-0">{entry.xp} XP</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Quick Actions */}
          <section className="glass rounded-3xl p-5 space-y-3">
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">Quick Launch</h2>
            <div className="grid grid-cols-2 gap-2">
              {[
                { tab: 'chat', label: 'Chat Studio', Icon: MessageSquare },
                { tab: 'workspace', label: 'Workspace', Icon: Code2 },
                { tab: 'prep', label: 'Company Prep', Icon: Briefcase },
                { tab: 'feed', label: 'Knowledge', Icon: BookOpen },
              ].map(({ tab, label, Icon }) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => onNavigate(tab)}
                  className="flex items-center gap-2 px-3 py-2.5 rounded-xl bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-xs font-medium text-[var(--text-primary)] transition-colors"
                >
                  <Icon className="w-3.5 h-3.5 text-[var(--primary-link)] shrink-0" />
                  <span className="truncate">{label}</span>
                </button>
              ))}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
