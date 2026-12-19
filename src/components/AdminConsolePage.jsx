import React, { useEffect, useState, useCallback } from 'react';
import { Shield, Users, Crown, Search, ToggleLeft, DollarSign, ShieldCheck, Layers } from 'lucide-react';
import {
  getAdminOverviewRequest,
  listAdminUsersRequest,
  adminUpdateUserRoleRequest,
  adminGrantPlanRequest,
  adminRunExpirySweepRequest,
  getAdminFlagsRequest,
  setAdminFlagRequest,
  getAdminFinopsRequest,
  getAdminAuditTrailRequest,
  verifyAdminAuditChainRequest,
  getAdminWebhookDlqRequest,
  runAdminOutboxProcessRequest,
  reconcileAdminBillingRequest,
  replayAdminWebhookDlqRequest,
} from '../utils/apiClient';

function usd(cents) {
  return `$${((Number(cents) || 0) / 100).toFixed(2)}`;
}

function usdExact(val) {
  const num = Number(val) || 0;
  return num > 0 && num < 0.01 ? `$${num.toFixed(6)}` : `$${num.toFixed(2)}`;
}

export default function AdminConsolePage() {
  const [overview, setOverview] = useState(null);
  const [users, setUsers] = useState([]);
  const [flags, setFlags] = useState([]);
  const [finops, setFinops] = useState(null);
  const [auditEntries, setAuditEntries] = useState([]);
  const [auditStatus, setAuditStatus] = useState(null);
  const [dlqItems, setDlqItems] = useState([]);
  const [search, setSearch] = useState('');
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(async (q = '') => {
    try {
      const [ov, us, fl, fo, au, dl] = await Promise.all([
        getAdminOverviewRequest(),
        listAdminUsersRequest(q),
        getAdminFlagsRequest().catch(() => ({ flags: [] })),
        getAdminFinopsRequest().catch(() => null),
        getAdminAuditTrailRequest(12).catch(() => ({ entries: [] })),
        getAdminWebhookDlqRequest(10).catch(() => ({ items: [] })),
      ]);
      setOverview(ov);
      setUsers(us.users || []);
      setFlags(fl.flags || []);
      setFinops(fo);
      setAuditEntries(au.entries || []);
      setDlqItems(dl.items || []);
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

  const toggleFlag = async (flagKey, nextEnabled) => {
    setMsg('');
    setError('');
    try {
      await setAdminFlagRequest(flagKey, { enabled: nextEnabled });
      setMsg(`Flag "${flagKey}" set to ${nextEnabled ? 'ON' : 'OFF'}.`);
      load(search);
    } catch (err) {
      setError(err.message);
    }
  };

  const verifyChain = async () => {
    setMsg('');
    setError('');
    try {
      const res = await verifyAdminAuditChainRequest();
      setAuditStatus(res);
      setMsg(res.valid ? `Audit chain verified (${res.checked} entries intact).` : `Audit chain mismatch at seq ${res.brokenAtSeq}.`);
    } catch (err) {
      setError(err.message);
    }
  };

  const processOutbox = async () => {
    setMsg('');
    setError('');
    try {
      const res = await runAdminOutboxProcessRequest(25);
      setMsg(`Outbox batch: claimed ${res.claimed}, completed ${res.completed}, retried ${res.retried}, dead-letter ${res.deadLettered}.`);
      load(search);
    } catch (err) {
      setError(err.message);
    }
  };

  const reconcileBilling = async () => {
    setMsg('');
    setError('');
    try {
      const res = await reconcileAdminBillingRequest();
      setMsg(`Billing reconcile: ${res.totalPaid} paid checked · ${res.synced} synced · ${res.drifted?.length || 0} drifted · ${res.skipped} skipped.`);
    } catch (err) {
      setError(err.message);
    }
  };

  const replayDlqItem = async (id) => {
    setMsg('');
    setError('');
    try {
      const res = await replayAdminWebhookDlqRequest(id);
      setMsg(`Replayed ${res.provider} webhook (${res.status}).`);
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
            Manage user roles (user / mentor / admin), override plan tiers, and inspect billing events.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={reconcileBilling}
            className="px-3.5 py-2 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-primary)] text-xs font-semibold hover:opacity-90"
          >
            Reconcile Billing
          </button>
          <button
            type="button"
            onClick={runExpirySweep}
            className="px-3.5 py-2 rounded-full bg-[var(--primary)] text-[var(--primary-ink)] text-xs font-semibold hover:opacity-90"
          >
            Run Expiry Sweep
          </button>
        </div>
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

      <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="glass rounded-3xl p-5 space-y-3">
          <h2 className="text-sm font-semibold text-[var(--text-primary)] flex items-center gap-2">
            <ToggleLeft className="w-4 h-4 text-[var(--primary-link)]" /> Runtime Feature Flags &amp; Kill Switches
          </h2>
          <div className="space-y-2">
            {flags.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)]">No feature flags loaded.</p>
            ) : (
              flags.map((f) => (
                <div
                  key={f.flagKey}
                  className="flex items-center justify-between gap-3 rounded-2xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] px-3.5 py-2.5"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-mono font-semibold text-[var(--text-primary)] truncate">{f.flagKey}</div>
                    {f.description && (
                      <div className="text-[11px] text-[var(--text-secondary)] truncate">{f.description}</div>
                    )}
                  </div>
                  <button
                    type="button"
                    aria-label={`Toggle ${f.flagKey}`}
                    aria-pressed={Boolean(f.enabled)}
                    onClick={() => toggleFlag(f.flagKey, !f.enabled)}
                    className={`shrink-0 px-3 py-1 rounded-full text-[11px] font-bold ${
                      f.enabled
                        ? 'bg-[var(--primary)] text-[var(--primary-ink)]'
                        : 'bg-[var(--accent-red-soft)] text-[var(--accent-red-ink)]'
                    }`}
                  >
                    {f.enabled ? 'ON' : 'OFF'}
                  </button>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="glass rounded-3xl p-5 space-y-3 overflow-x-auto">
          <h2 className="text-sm font-semibold text-[var(--text-primary)] flex items-center gap-2">
            <DollarSign className="w-4 h-4 text-[var(--primary-link)]" /> AI Unit Economics ({finops?.windowDays || 30}d FinOps)
          </h2>
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-[var(--border-subtle)] text-left text-[var(--text-muted)]">
                <th className="py-1.5 pr-3">Tier</th>
                <th className="py-1.5 pr-3">Calls</th>
                <th className="py-1.5 pr-3">Tokens</th>
                <th className="py-1.5 pr-3">AI Cost</th>
                <th className="py-1.5 pr-3">Live Rev</th>
                <th className="py-1.5">Sandbox Rev</th>
              </tr>
            </thead>
            <tbody>
              {(finops?.byTier || []).map((row) => (
                <tr key={row.planTier} className="border-b border-[var(--border-subtle)]/40">
                  <td className="py-2 pr-3 font-semibold uppercase text-[var(--text-primary)]">{row.planTier}</td>
                  <td className="py-2 pr-3 text-[var(--text-primary)]">{row.calls}</td>
                  <td className="py-2 pr-3 font-mono text-[var(--text-secondary)]">{row.totalTokens.toLocaleString()}</td>
                  <td className="py-2 pr-3 font-mono text-[var(--text-primary)]">{usdExact(row.aiCostUsd)}</td>
                  <td className="py-2 pr-3 font-mono text-[var(--primary-link)]">{usdExact(row.liveRevenueUsd)}</td>
                  <td className="py-2 font-mono text-[var(--text-secondary)]">{usdExact(row.sandboxRevenueUsd)}</td>
                </tr>
              ))}
              {(!finops || !finops.byTier?.length) && (
                <tr>
                  <td colSpan={6} className="py-3 text-[var(--text-muted)]">No AI usage recorded yet.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="glass rounded-3xl p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-[var(--text-primary)] flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[var(--primary-link)]" /> Immutable Audit Chain
            </h2>
            <button
              type="button"
              onClick={verifyChain}
              className="px-3 py-1 rounded-full bg-[var(--primary)] text-[var(--primary-ink)] text-[11px] font-semibold hover:opacity-90"
            >
              Verify Chain
            </button>
          </div>
          {auditStatus && (
            <div
              className={`rounded-2xl px-3.5 py-2 text-xs font-medium ${
                auditStatus.valid
                  ? 'bg-[var(--primary-soft)] text-[var(--text-primary)]'
                  : 'bg-[var(--accent-red-soft)] text-[var(--accent-red-ink)]'
              }`}
            >
              {auditStatus.valid
                ? `Valid hash chain (${auditStatus.checked} entries verified)`
                : `Broken at seq ${auditStatus.brokenAtSeq} (${auditStatus.reason})`}
            </div>
          )}
          <div className="space-y-1.5 max-h-56 overflow-y-auto">
            {auditEntries.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)]">No audit trail entries yet.</p>
            ) : (
              auditEntries.map((entry) => (
                <div
                  key={entry.seq}
                  className="flex items-center justify-between gap-2 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] px-3 py-2 text-[11px]"
                >
                  <div className="min-w-0">
                    <span className="font-mono text-[var(--text-muted)] mr-1.5">#{entry.seq}</span>
                    <span className="font-semibold text-[var(--text-primary)]">{entry.action}</span>
                    {entry.targetId && (
                      <span className="text-[var(--text-secondary)] ml-1.5 truncate">({entry.targetId})</span>
                    )}
                  </div>
                  <span className="shrink-0 font-mono text-[var(--primary-link)]">{entry.hashPrefix}</span>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="glass rounded-3xl p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-[var(--text-primary)] flex items-center gap-2">
              <Layers className="w-4 h-4 text-[var(--primary-link)]" /> Outbox &amp; Webhook DLQ
            </h2>
            <button
              type="button"
              onClick={processOutbox}
              className="px-3 py-1 rounded-full bg-[var(--primary)] text-[var(--primary-ink)] text-[11px] font-semibold hover:opacity-90"
            >
              Process Outbox
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
            <div className="rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] p-2.5">
              <div className="text-[10px] text-[var(--text-muted)] uppercase">Pending</div>
              <div className="text-base font-bold text-[var(--text-primary)]">{finops?.outbox?.pending || 0}</div>
            </div>
            <div className="rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] p-2.5">
              <div className="text-[10px] text-[var(--text-muted)] uppercase">Completed</div>
              <div className="text-base font-bold text-[var(--primary-link)]">{finops?.outbox?.completed || 0}</div>
            </div>
            <div className="rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] p-2.5">
              <div className="text-[10px] text-[var(--text-muted)] uppercase">Outbox DLQ</div>
              <div className="text-base font-bold text-[var(--text-primary)]">{finops?.outbox?.dead_letter || 0}</div>
            </div>
            <div className="rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] p-2.5">
              <div className="text-[10px] text-[var(--text-muted)] uppercase">Webhook DLQ</div>
              <div className="text-base font-bold text-[var(--text-primary)]">{finops?.webhookDlq?.failed || 0}</div>
            </div>
          </div>
          <div className="space-y-1.5 max-h-40 overflow-y-auto">
            {dlqItems.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)]">Webhook dead-letter queue is empty.</p>
            ) : (
              dlqItems.map((item) => (
                <div
                  key={item.id}
                  className="rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] px-3 py-2 text-[11px]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold uppercase text-[var(--text-primary)]">{item.provider}</span>
                    <div className="flex items-center gap-2">
                      <span className="text-[var(--text-muted)]">{item.status}</span>
                      {item.status === 'failed' && (
                        <button
                          type="button"
                          onClick={() => replayDlqItem(item.id)}
                          className="px-2 py-0.5 rounded-full bg-[var(--primary-soft)] text-[var(--primary-link)] font-semibold hover:opacity-90"
                        >
                          Replay
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="text-[var(--text-secondary)] truncate">{item.errorMessage}</div>
                </div>
              ))
            )}
          </div>
        </div>
      </section>

      {overview?.recentBillingEvents?.length > 0 && (
        <section className="glass rounded-3xl p-5 space-y-3 overflow-x-auto">
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">Recent Billing Events</h2>
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-[var(--border-subtle)] text-left text-[var(--text-muted)]">
                <th className="py-1.5 pr-3">Event</th>
                <th className="py-1.5 pr-3">Tier</th>
                <th className="py-1.5 pr-3">Provider</th>
                <th className="py-1.5 pr-3">Amount</th>
                <th className="py-1.5">When</th>
              </tr>
            </thead>
            <tbody>
              {overview.recentBillingEvents.map((ev) => (
                <tr key={ev.id} className="border-b border-[var(--border-subtle)]/40">
                  <td className="py-2 pr-3 font-medium text-[var(--text-primary)]">{ev.event_type || ev.eventType}</td>
                  <td className="py-2 pr-3 uppercase text-[var(--text-secondary)]">{ev.plan_tier || ev.planTier || '—'}</td>
                  <td className="py-2 pr-3 text-[var(--text-secondary)]">{ev.provider || '—'}</td>
                  <td className="py-2 pr-3 font-mono text-[var(--text-primary)]">{usd(ev.amount_cents ?? ev.amountCents ?? 0)}</td>
                  <td className="py-2 text-[var(--text-muted)]">
                    {(ev.created_at || ev.createdAt) ? new Date(ev.created_at || ev.createdAt).toLocaleString() : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}
