import React, { useEffect, useState } from 'react';
import { Trophy, Flame, ShieldCheck, Lock, Save } from 'lucide-react';
import { getLeaderboardRequest, updateLeaderboardPrefsRequest, listCompaniesRequest } from '../utils/apiClient';

export default function LeaderboardPage({ user, onUserUpdated, onUpgradeRequired }) {
  const [windowKey, setWindowKey] = useState('all');
  const [company, setCompany] = useState('');
  const [companies, setCompanies] = useState([]);
  const [board, setBoard] = useState({ entries: [], myRank: null });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [handle, setHandle] = useState(user?.displayHandle || user?.name || '');
  const [visible, setVisible] = useState(user?.showOnLeaderboard !== false);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState('');

  useEffect(() => {
    listCompaniesRequest().then((r) => setCompanies(r.companies || [])).catch(() => {});
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    getLeaderboardRequest({ window: windowKey, company, limit: 50 })
      .then((res) => {
        if (active) {
          setBoard(res);
          setError('');
        }
      })
      .catch((err) => {
        if (err.data?.code === 'UPGRADE_REQUIRED') {
          onUpgradeRequired?.(err.data);
          setCompany('');
        } else if (active) {
          setError(err.message || 'Could not load leaderboard.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [windowKey, company, onUpgradeRequired]);

  const savePrefs = async (e) => {
    e.preventDefault();
    setSaving(true);
    setSavedMsg('');
    setError('');
    try {
      const res = await updateLeaderboardPrefsRequest({
        displayHandle: handle,
        showOnLeaderboard: visible,
      });
      setSavedMsg('Privacy & display handle saved.');
      onUserUpdated?.({ ...user, ...res.preferences });
      const refreshed = await getLeaderboardRequest({ window: windowKey, company, limit: 50 });
      setBoard(refreshed);
    } catch (err) {
      setError(err.message || 'Could not save preferences.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-[1200px] mx-auto px-3 sm:px-5 lg:px-6 py-5 sm:py-7 space-y-5">
      <section className="glass rounded-3xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-lg sm:text-xl font-bold text-[var(--text-primary)] flex items-center gap-2">
            <Trophy className="w-5 h-5 text-[var(--accent-gold)]" /> Global Leaderboard
          </h1>
          <p className="text-xs text-[var(--text-secondary)]">
            Verified XP from solving problems, Coach reviews, quizzes &amp; Advisor runs. Emails are never shown.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex glass-subtle p-1 rounded-full">
            {[
              { id: 'all', label: 'All-Time' },
              { id: 'month', label: 'Month' },
              { id: 'week', label: 'Week' },
            ].map((w) => (
              <button
                key={w.id}
                type="button"
                onClick={() => setWindowKey(w.id)}
                className={`px-3 py-1 rounded-full text-xs font-medium transition-colors ${
                  windowKey === w.id ? 'bg-[var(--primary)] text-[var(--primary-ink)] font-semibold' : 'text-[var(--text-secondary)]'
                }`}
              >
                {w.label}
              </button>
            ))}
          </div>

          <select
            aria-label="Filter by company track"
            value={company}
            onChange={(e) => setCompany(e.target.value)}
            className="px-3 py-1.5 rounded-full glass-subtle text-xs text-[var(--text-primary)] bg-transparent outline-none"
          >
            <option value="">All Tracks</option>
            {companies.map((c) => (
              <option key={c.slug} value={c.slug}>
                {c.name} {user?.effectivePlan === 'free' && user?.role !== 'admin' ? '(Pro)' : ''}
              </option>
            ))}
          </select>
        </div>
      </section>

      {error && (
        <div className="rounded-2xl bg-[var(--accent-red-soft)] border border-[var(--accent-red)]/30 px-4 py-3 text-xs text-[var(--accent-red-ink)]">
          {error}
        </div>
      )}

      {/* Pinned current user rank */}
      {board.myRank && (
        <section className="glass rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 border border-[var(--primary)]/40">
          <div className="flex items-center gap-3">
            <div className="px-3 py-1.5 rounded-xl bg-[var(--primary-soft)] text-[var(--primary-link)] text-sm font-bold">
              {board.myRank.hiddenReason ? 'Hidden (Staff)' : board.myRank.hidden ? 'Hidden' : `#${board.myRank.rank}`}
            </div>
            <div>
              <div className="text-sm font-semibold text-[var(--text-primary)]">{board.myRank.handle} (You)</div>
              <div className="text-xs text-[var(--text-secondary)]">
                {board.myRank.hiddenReason || `${board.myRank.xp} XP · ${board.myRank.streakDays}d streak`}
              </div>
            </div>
          </div>
          {board.myRank.badge && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[var(--bg-elevated)] text-[10px] font-bold uppercase text-[var(--primary-link)]">
              <ShieldCheck className="w-3 h-3" /> {board.myRank.badge}
            </span>
          )}
        </section>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Table */}
        <section className="lg:col-span-8 glass rounded-3xl p-4 sm:p-5 overflow-x-auto">
          {loading ? (
            <p className="text-xs text-[var(--text-secondary)] py-6 text-center">Loading rankings…</p>
          ) : board.entries.length === 0 ? (
            <p className="text-xs text-[var(--text-secondary)] py-6 text-center">
              No ranked learners for this filter yet. Be the first to solve a problem!
            </p>
          ) : (
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] text-left text-[var(--text-muted)]">
                  <th className="py-2 pr-3">Rank</th>
                  <th className="py-2 pr-3">Learner</th>
                  <th className="py-2 pr-3 text-right">Solved</th>
                  <th className="py-2 pr-3 text-right">Streak</th>
                  <th className="py-2 text-right">XP</th>
                </tr>
              </thead>
              <tbody>
                {board.entries.map((entry) => (
                  <tr
                    key={`${entry.rank}-${entry.handle}`}
                    className={`border-b border-[var(--border-subtle)]/40 ${entry.isCurrentUser ? 'bg-[var(--primary-soft)]' : ''}`}
                  >
                    <td className="py-2.5 pr-3 font-bold text-[var(--text-primary)]">#{entry.rank}</td>
                    <td className="py-2.5 pr-3">
                      <div className="flex items-center gap-1.5">
                        <span className="font-semibold text-[var(--text-primary)]">{entry.handle}</span>
                        {entry.badge && (
                          <span className="px-1.5 py-0.5 rounded-full bg-[var(--bg-elevated)] text-[9px] font-bold uppercase text-[var(--primary-link)]">
                            {entry.badge}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-2.5 pr-3 text-right text-[var(--text-secondary)]">{entry.solvedCount}</td>
                    <td className="py-2.5 pr-3 text-right">
                      <span className="inline-flex items-center gap-1 text-[var(--text-secondary)]">
                        <Flame className="w-3 h-3 text-[var(--accent-red)]" /> {entry.streakDays}d
                      </span>
                    </td>
                    <td className="py-2.5 text-right font-bold text-[var(--primary-link)]">{entry.xp.toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        {/* Privacy Settings */}
        <section className="lg:col-span-4 glass rounded-3xl p-5 space-y-4 self-start">
          <div className="space-y-1">
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">Your Leaderboard Profile</h2>
            <p className="text-xs text-[var(--text-secondary)]">Control your public nickname &amp; visibility.</p>
          </div>
          <form onSubmit={savePrefs} className="space-y-3">
            <label className="block space-y-1">
              <span className="text-xs text-[var(--text-secondary)]">Display Handle</span>
              <input
                type="text"
                aria-label="Display handle"
                value={handle}
                onChange={(e) => setHandle(e.target.value)}
                minLength={2}
                maxLength={32}
                className="w-full px-3.5 py-2 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] outline-none focus:border-[var(--primary)]"
              />
            </label>
            <label className="flex items-center gap-2 text-xs text-[var(--text-primary)] cursor-pointer">
              <input
                type="checkbox"
                aria-label="Show me on the global leaderboard"
                disabled={user?.role === 'admin' || user?.role === 'mentor'}
                checked={user?.role === 'admin' || user?.role === 'mentor' ? false : visible}
                onChange={(e) => setVisible(e.target.checked)}
                className="accent-[var(--primary)]"
              />
              {user?.role === 'admin' || user?.role === 'mentor'
                ? 'Staff accounts (admin/mentor) are excluded from rankings'
                : 'Show me on the global leaderboard'}
            </label>
            {savedMsg && <p className="text-xs text-[var(--primary-link)]">{savedMsg}</p>}
            <button
              type="submit"
              disabled={saving}
              className="w-full px-4 py-2 rounded-full bg-[var(--primary)] text-[var(--primary-ink)] text-xs font-semibold flex items-center justify-center gap-1.5 hover:opacity-90 disabled:opacity-60"
            >
              <Save className="w-3.5 h-3.5" /> {saving ? 'Saving…' : 'Save Preferences'}
            </button>
          </form>
          {user?.effectivePlan === 'free' && user?.role !== 'admin' && (
            <div className="rounded-xl bg-[var(--bg-elevated)] p-3 flex items-start gap-2 text-[11px] text-[var(--text-secondary)]">
              <Lock className="w-3.5 h-3.5 text-[var(--primary-link)] shrink-0 mt-0.5" />
              <span>Upgrade to Pro or Elite to filter rankings by specific company tracks and unlock the Elite badge.</span>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
