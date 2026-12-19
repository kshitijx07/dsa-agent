import React, { useEffect, useState, useCallback } from 'react';
import { Shield, Users, Crown, Search } from 'lucide-react';
import {
  getAdminOverviewRequest,
  listAdminUsersRequest,
  adminUpdateUserRoleRequest,
  adminGrantPlanRequest,
  adminRunExpirySweepRequest,
} from '../utils/apiClient';

function usd(cents) {
  return `$${((Number(cents) || 0) / 100).toFixed(2)}`;
}

export default function AdminConsolePage() {
  const [overview, setOverview] = useState(null);
  const [users, setUsers] = useState([]);
  const [search, setSearch] = useState('');
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(async (q = '') => {
    try {
      const [ov, us] = await Promise.all([getAdminOverviewRequest(), listAdminUsersRequest(q)]);
      setOverview(ov);
      setUsers(us.users || []);
      setError('');
    } catch (err) {
      setError(err.message || 'Admin access required.');
    }
  }, []);

  useEffect(() => {
    load('');
  }, [load]);

  const changeRole = async (userId, role) => {
    setMsg('');
    try {
      await adminUpdateUserRoleRequest(userId, role);
      setMsg(`Updated role to ${role}.`);
      load(search);
    } catch (err) {
      setError(err.message);
    }
  };

  const changePlan = async (userId, planTier) => {
    setMsg('');
    try {
      await adminGrantPlanRequest(userId, { planTier, billingCycle: 'monthly' });
      setMsg(`Granted ${planTier.toUpperCase()} plan.`);
      load(search);
    } catch (err) {
      setError(err.message);
    }
  };

  const runExpirySweep = async () => {
    setMsg('');
    setError('');
    try {
      const res = await adminRunExpirySweepRequest();
      setMsg(`Expiry sweep complete: ${res.expiredCount} ended subscription(s) returned to Free.`);
      load(search);
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div className="max-w-[1400px] mx-auto px-3 sm:px-5 lg:px-6 py-5 sm:py-7 space-y-5">
      <section className="glass rounded-3xl p-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg sm:text-xl font-bold text-[var(--text-primary)] flex items-center gap-2">
            <Shield className="w-5 h-5 text-[var(--primary-link)]" /> Admin Console (RBAC &amp; Subscriptions)
          </h1>
          <p className="text-xs text-[var(--text-secondary)]">
            Manage user roles (`user` / `mentor` / `admin`), override plan tiers, and inspect billing events.
          </p>
        </div>
        <button
          type="button"
          onClick={runExpirySweep}
          className="px-3.5 py-2 rounded-full bg-[var(--primary)] text-[var(--primary-ink)] text-xs font-semibold hover:opacity-90"
        >
          Run Expiry Sweep
        </button>
      </section>

      {msg && <div className="rounded-2xl bg-[var(--primary-soft)] px-4 py-2.5 text-xs text-[var(--text-primary)] font-medium">{msg}</div>}
      {error && <div className="rounded-2xl bg-[var(--accent-red-soft)] px-4 py-2.5 text-xs text-[var(--accent-red-ink)]">{error}</div>}

      {overview && (
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <div className="glass rounded-2xl p-4 space-y-1">
            <div className="text-xs text-[var(--text-secondary)] flex items-center gap-1.5"><Users className="w-3.5 h-3.5" /> Total Users</div>
            <div className="text-2xl font-bold text-[var(--text-primary)]">{overview.users.total_users}</div>
            <div className="text-[11px] text-[var(--text-muted)]">{overview.users.admins} admin · {overview.users.mentors} mentor</div>
          </div>
          <div className="glass rounded-2xl p-4 space-y-1">
            <div className="text-xs text-[var(--text-secondary)] flex items-center gap-1.5"><Crown className="w-3.5 h-3.5" /> Plan Split</div>
            <div className="text-sm font-bold text-[var(--text-primary)] pt-1">
              Free {overview.planDistribution.free} · Pro {overview.planDistribution.pro} · Elite {overview.planDistribution.elite}
            </div>
            <div className="text-[11px] text-[var(--text-muted)]">Mode: {overview.billingMode}</div>
          </div>
          <div className="glass rounded-2xl p-4 space-y-1">
            <div className="text-xs text-[var(--text-secondary)]">Live Stripe Revenue</div>
            <div className="text-2xl font-bold text-[var(--primary-link)]">{usd(overview.revenue.liveCents)}</div>
            <div className="text-[11px] text-[var(--text-muted)]">Verified live checkouts</div>
          </div>
          <div className="glass rounded-2xl p-4 space-y-1">
            <div className="text-xs text-[var(--text-secondary)]">Sandbox Demo Total</div>
            <div className="text-2xl font-bold text-[var(--text-primary)]">{usd(overview.revenue.demoCents)}</div>
            <div className="text-[11px] text-[var(--text-muted)]">Simulated (no charge)</div>
          </div>
        </section>
      )}

      <section className="glass rounded-3xl p-5 space-y-4 overflow-x-auto">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">Users &amp; Entitlements</h2>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              load(search);
            }}
            className="flex items-center gap-2"
          >
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                aria-label="Search users by email or name"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search email or name…"
                className="pl-8 pr-3 py-1.5 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] outline-none"
              />
            </div>
            <button type="submit" className="px-3 py-1.5 rounded-full bg-[var(--primary)] text-[var(--primary-ink)] text-xs font-semibold">
              Find
            </button>
          </form>
        </div>

        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-[var(--border-subtle)] text-left text-[var(--text-muted)]">
              <th className="py-2 pr-3">User</th>
              <th className="py-2 pr-3">Role (RBAC)</th>
              <th className="py-2 pr-3">Plan Tier</th>
              <th className="py-2 pr-3">Status</th>
              <th className="py-2 pr-3">Rate Limit</th>
              <th className="py-2 pr-3">Ends</th>
              <th className="py-2 pr-3">XP</th>
              <th className="py-2">Provider</th>
            </tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id} className="border-b border-[var(--border-subtle)]/40">
                <td className="py-2.5 pr-3">
                  <div className="font-semibold text-[var(--text-primary)]">{u.name}</div>
                  <div className="text-[11px] text-[var(--text-secondary)]">{u.email}</div>
                </td>
                <td className="py-2.5 pr-3">
                  <select
                    aria-label={`Role for ${u.email}`}
                    value={u.role}
                    onChange={(e) => changeRole(u.id, e.target.value)}
                    className="px-2.5 py-1 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
                  >
                    <option value="user">user</option>
                    <option value="mentor">mentor</option>
                    <option value="admin">admin</option>
                  </select>
                </td>
                <td className="py-2.5 pr-3">
                  <select
                    aria-label={`Plan for ${u.email}`}
                    value={u.planTier}
                    onChange={(e) => changePlan(u.id, e.target.value)}
                    className="px-2.5 py-1 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
                  >
                    <option value="free">free</option>
                    <option value="pro">pro</option>
                    <option value="elite">elite</option>
                  </select>
                </td>
                <td className="py-2.5 pr-3">
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                    u.planStatus === 'expired'
                      ? 'bg-[var(--accent-red-soft)] text-[var(--accent-red-ink)]'
                      : 'bg-[var(--primary-soft)] text-[var(--primary-link)]'
                  }`}>
                    {u.planStatus}
                  </span>
                </td>
                <td className="py-2.5 pr-3 font-mono text-[var(--text-primary)]">{u.rateLimitPerMinute || 120}/min</td>
                <td className="py-2.5 pr-3 text-[var(--text-secondary)]">
                  {u.currentPeriodEnd ? new Date(u.currentPeriodEnd).toLocaleDateString() : '—'}
                </td>
                <td className="py-2.5 pr-3 font-medium text-[var(--text-primary)]">{u.xpTotal}</td>
                <td className="py-2.5 text-[var(--text-secondary)]">{u.provider}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}
