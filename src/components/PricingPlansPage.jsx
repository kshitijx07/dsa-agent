import React, { useEffect, useState } from 'react';
import { Check, Crown, Sparkles, ShieldAlert, Receipt, X, CheckCircle2, XCircle } from 'lucide-react';
import {
  getPlansRequest,
  getSubscriptionRequest,
  checkoutPlanRequest,
  verifyRazorpayPaymentRequest,
  cancelSubscriptionRequest,
  getBillingHistoryRequest,
  safeExternalUrl,
} from '../utils/apiClient';

function formatPrice(cents) {
  if (!cents) return '$0';
  return `$${(cents / 100).toFixed(cents % 100 === 0 ? 0 : 2)}`;
}

export default function PricingPlansPage({ user, onSessionRefreshed }) {
  const [cycle, setCycle] = useState('monthly');
  const [catalog, setCatalog] = useState({ plans: [], isDemoBilling: true, billingMode: 'demo' });
  const [subInfo, setSubInfo] = useState(null);
  const [history, setHistory] = useState([]);
  const [busyTier, setBusyTier] = useState('');
  const [rzpOrder, setRzpOrder] = useState(null);
  const [rzpBusy, setRzpBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const loadAll = async () => {
    try {
      const [cat, sub, hist] = await Promise.all([
        getPlansRequest(),
        getSubscriptionRequest(),
        getBillingHistoryRequest(),
      ]);
      setCatalog(cat);
      setSubInfo(sub);
      setHistory(hist.history || []);
    } catch (err) {
      setError(err.message || 'Could not load subscription plans.');
    }
  };

  useEffect(() => {
    loadAll();
  }, [user?.id]);

  const handleSelectPlan = async (planTier) => {
    setBusyTier(planTier);
    setError('');
    setNotice('');
    try {
      const res = await checkoutPlanRequest({ planTier, billingCycle: cycle });
      if (res.mode === 'stripe' && res.checkoutUrl) {
        const safeUrl = safeExternalUrl(res.checkoutUrl);
        if (!safeUrl) {
          setError('Invalid checkout URL returned by payment provider.');
          return;
        }
        window.location.href = safeUrl;
        return;
      }
      if (res.mode === 'razorpay_sandbox' && res.orderId) {
        setRzpOrder(res);
        setNotice(res.message || 'Razorpay Sandbox order created.');
        return;
      }
      setNotice(res.message || `Switched to ${planTier.toUpperCase()}.`);
      await loadAll();
      await onSessionRefreshed?.();
    } catch (err) {
      setError(err.message || 'Checkout failed.');
    } finally {
      setBusyTier('');
    }
  };

  const handleVerifyRazorpay = async (simulateResult) => {
    if (!rzpOrder?.orderId) return;
    setRzpBusy(true);
    setError('');
    setNotice('');
    try {
      const res = await verifyRazorpayPaymentRequest({
        orderId: rzpOrder.orderId,
        simulateResult,
      });
      if (res.verified) {
        setNotice(res.message || 'Razorpay Sandbox payment verified!');
        setRzpOrder(null);
        await loadAll();
        await onSessionRefreshed?.();
      } else {
        setError(res.message || 'Simulated payment failed.');
        setRzpOrder(null);
        await loadAll();
      }
    } catch (err) {
      setError(err.message || 'Payment verification failed.');
    } finally {
      setRzpBusy(false);
    }
  };

  const handleCancel = async () => {
    setBusyTier('cancel');
    setError('');
    setNotice('');
    try {
      const res = await cancelSubscriptionRequest();
      setNotice(res.message || 'Subscription canceled.');
      await loadAll();
    } catch (err) {
      setError(err.message || 'Could not cancel subscription.');
    } finally {
      setBusyTier('');
    }
  };

  const currentTier = subInfo?.subscription?.planTier || user?.planTier || 'free';

  return (
    <div className="max-w-[1320px] mx-auto px-3 sm:px-5 lg:px-6 py-5 sm:py-8 space-y-6">
      <section className="text-center space-y-3 max-w-2xl mx-auto">
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[var(--primary-soft)] text-[var(--primary-link)] text-xs font-semibold">
          <Crown className="w-3.5 h-3.5" /> 3-Tier DSA Intelligence Plans
        </span>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--text-primary)]">
          Upgrade your AI model, limits &amp; company prep
        </h1>
        <p className="text-sm text-[var(--text-secondary)]">
          Larger Gemini reasoning models, bigger chat &amp; image limits, company-specific training questions, downloadable cheat sheets, and the Prep Advisor agent.
        </p>

        <div className="inline-flex glass-subtle p-1 rounded-full">
          <button
            type="button"
            onClick={() => setCycle('monthly')}
            className={`px-4 py-1.5 rounded-full text-xs font-semibold transition-all ${
              cycle === 'monthly' ? 'bg-[var(--primary)] text-[var(--primary-ink)]' : 'text-[var(--text-secondary)]'
            }`}
          >
            Monthly
          </button>
          <button
            type="button"
            onClick={() => setCycle('annual')}
            className={`px-4 py-1.5 rounded-full text-xs font-semibold transition-all ${
              cycle === 'annual' ? 'bg-[var(--primary)] text-[var(--primary-ink)]' : 'text-[var(--text-secondary)]'
            }`}
          >
            Annual (Save 20%)
          </button>
        </div>
      </section>

      {catalog.isDemoBilling && (
        <div className="max-w-3xl mx-auto rounded-2xl glass-subtle px-4 py-3 flex items-center gap-2.5 text-xs text-[var(--text-secondary)] border border-[var(--accent-gold)]/40">
          <ShieldAlert className="w-4 h-4 text-[var(--accent-gold)] shrink-0" />
          <span>
            {catalog.billingMode === 'razorpay_sandbox' ? (
              <>
                <strong className="text-[var(--text-primary)]">Razorpay Virtual Sandbox Active:</strong> Orders, Customers, Subscriptions &amp; Captures are sent to <code className="px-1 rounded bg-[var(--bg-elevated)]">{catalog.razorpaySandboxUrl}</code>. <strong>No real money is charged.</strong>
              </>
            ) : (
              <>
                <strong className="text-[var(--text-primary)]">Demo / Sandbox Billing Mode:</strong> Switching plans updates your real PostgreSQL subscription &amp; quotas instantly. No real payment card is charged.
              </>
            )}
          </span>
        </div>
      )}

      {notice && (
        <div className="max-w-3xl mx-auto rounded-2xl bg-[var(--primary-soft)] border border-[var(--primary)]/40 px-4 py-3 text-xs text-[var(--text-primary)] font-medium">
          {notice}
        </div>
      )}
      {error && (
        <div className="max-w-3xl mx-auto rounded-2xl bg-[var(--accent-red-soft)] border border-[var(--accent-red)]/30 px-4 py-3 text-xs text-[var(--accent-red-ink)]">
          {error}
        </div>
      )}

      {subInfo?.subscription && (
        <div className="max-w-3xl mx-auto rounded-2xl glass p-4 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div className="rounded-xl bg-[var(--bg-elevated)] px-3.5 py-2.5 space-y-0.5">
            <div className="text-[11px] text-[var(--text-muted)]">Current Plan</div>
            <div className="flex items-center gap-2">
              <span className="text-sm font-bold uppercase text-[var(--primary-link)]">{subInfo.subscription.effectivePlan}</span>
              <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                subInfo.subscription.status === 'expired'
                  ? 'bg-[var(--accent-red-soft)] text-[var(--accent-red-ink)]'
                  : 'bg-[var(--primary-soft)] text-[var(--primary-link)]'
              }`}>
                {subInfo.subscription.cancelAtPeriodEnd ? 'canceling' : subInfo.subscription.status}
              </span>
            </div>
          </div>
          <div className="rounded-xl bg-[var(--bg-elevated)] px-3.5 py-2.5 space-y-0.5">
            <div className="text-[11px] text-[var(--text-muted)]">API Speed Limit</div>
            <div className="text-sm font-semibold text-[var(--text-primary)]">
              {subInfo.subscription.rateLimitPerMinute} req / min
            </div>
          </div>
          <div className="rounded-xl bg-[var(--bg-elevated)] px-3.5 py-2.5 space-y-0.5">
            <div className="text-[11px] text-[var(--text-muted)]">Renewal / Expiry</div>
            <div className="text-sm font-semibold text-[var(--text-primary)]">
              {subInfo.subscription.currentPeriodEnd
                ? new Date(subInfo.subscription.currentPeriodEnd).toLocaleDateString()
                : 'No expiry'}
            </div>
          </div>
        </div>
      )}

      {/* 3-Tier Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-5">
        {(catalog.plans || []).map((plan) => {
          const isCurrent = currentTier === plan.id;
          const price = cycle === 'annual' ? plan.priceAnnualCents : plan.priceMonthlyCents;
          const periodLabel = plan.id === 'free' ? 'forever' : cycle === 'annual' ? '/ year' : '/ month';
          return (
            <div
              key={plan.id}
              className={`rounded-3xl p-6 flex flex-col justify-between gap-5 transition-all ${
                plan.popular ? 'glass-strong border-2 border-[var(--primary)] shadow-xl' : 'glass border border-[var(--glass-border)]'
              }`}
            >
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-lg font-bold text-[var(--text-primary)]">{plan.name}</h2>
                  <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                    plan.popular ? 'bg-[var(--primary)] text-[var(--primary-ink)]' : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                  }`}>
                    {isCurrent ? 'Current Plan' : plan.badge}
                  </span>
                </div>
                <p className="text-xs text-[var(--text-secondary)] leading-relaxed">{plan.tagline}</p>

                <div className="flex items-baseline gap-1.5">
                  <span className="text-3xl font-bold text-[var(--text-primary)]">{formatPrice(price)}</span>
                  <span className="text-xs text-[var(--text-muted)]">{periodLabel}</span>
                </div>

                <div className="rounded-xl bg-[var(--bg-elevated)] px-3 py-2 text-[11px] flex items-center gap-2 text-[var(--text-primary)]">
                  <Sparkles className="w-3.5 h-3.5 text-[var(--primary-link)] shrink-0" />
                  <span>{plan.model.label} · {plan.model.maxTokenBudget.toLocaleString()} ctx</span>
                </div>

                <ul className="space-y-2">
                  {plan.highlights.map((h) => (
                    <li key={h} className="flex items-start gap-2 text-xs text-[var(--text-primary)]">
                      <Check className="w-3.5 h-3.5 text-[var(--primary-link)] shrink-0 mt-0.5" />
                      <span>{h}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="space-y-2">
                <button
                  type="button"
                  disabled={isCurrent || busyTier === plan.id}
                  onClick={() => handleSelectPlan(plan.id)}
                  className={`w-full py-2.5 rounded-full text-xs font-semibold transition-all ${
                    isCurrent
                      ? 'bg-[var(--bg-elevated)] text-[var(--text-muted)] cursor-default'
                      : 'bg-[var(--primary)] text-[var(--primary-ink)] hover:opacity-90'
                  }`}
                >
                  {isCurrent
                    ? 'Active'
                    : busyTier === plan.id
                      ? 'Processing…'
                      : plan.id === 'free'
                        ? 'Switch to Free'
                        : `Choose ${plan.name}`}
                </button>
                {isCurrent && plan.id !== 'free' && !subInfo?.subscription?.cancelAtPeriodEnd && (
                  <button
                    type="button"
                    disabled={busyTier === 'cancel'}
                    onClick={handleCancel}
                    className="w-full py-1.5 rounded-full text-[11px] text-[var(--text-secondary)] hover:text-[var(--accent-red-ink)]"
                  >
                    Cancel renewal
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Billing History */}
      <section className="glass rounded-3xl p-5 space-y-3">
        <div className="flex items-center gap-2">
          <Receipt className="w-4 h-4 text-[var(--primary-link)]" />
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">Billing History</h3>
        </div>
        {history.length === 0 ? (
          <p className="text-xs text-[var(--text-secondary)]">No billing events yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] text-left text-[var(--text-muted)]">
                  <th className="py-2 pr-3">Date</th>
                  <th className="py-2 pr-3">Event</th>
                  <th className="py-2 pr-3">Plan</th>
                  <th className="py-2 pr-3">Provider</th>
                  <th className="py-2 text-right">Amount</th>
                </tr>
              </thead>
              <tbody>
                {history.map((item) => (
                  <tr key={item.id} className="border-b border-[var(--border-subtle)]/40">
                    <td className="py-2 pr-3 text-[var(--text-secondary)]">{new Date(item.createdAt).toLocaleDateString()}</td>
                    <td className="py-2 pr-3 font-medium text-[var(--text-primary)]">{item.eventType}</td>
                    <td className="py-2 pr-3 uppercase text-[var(--primary-link)] font-semibold">{item.planTier}</td>
                    <td className="py-2 pr-3 text-[var(--text-secondary)]">{item.provider}</td>
                    <td className="py-2 text-right font-semibold text-[var(--text-primary)]">{formatPrice(item.amountCents)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {rzpOrder && (
        <div
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => !rzpBusy && setRzpOrder(null)}
          role="dialog"
          aria-modal="true"
          aria-label="Razorpay Sandbox Checkout"
        >
          <div
            className="max-w-md w-full rounded-3xl glass-strong p-6 space-y-4 shadow-2xl border border-[var(--glass-border)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="px-2 py-0.5 rounded-full bg-[var(--primary-soft)] text-[var(--primary-link)] text-[10px] font-bold uppercase">
                  Razorpay Sandbox
                </span>
                <h3 className="text-base font-bold text-[var(--text-primary)] mt-1">
                  {rzpOrder.planName} ({rzpOrder.billingCycle})
                </h3>
                <p className="text-xs text-[var(--text-secondary)]">Virtual mock checkout — no real money is charged.</p>
              </div>
              <button
                type="button"
                onClick={() => setRzpOrder(null)}
                disabled={rzpBusy}
                aria-label="Close checkout"
                className="p-1.5 rounded-full hover:bg-[var(--bg-hover)] text-[var(--text-secondary)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-2xl bg-[var(--bg-elevated)] p-3.5 space-y-1.5 text-xs">
              <div className="flex justify-between">
                <span className="text-[var(--text-secondary)]">Amount</span>
                <span className="font-bold text-[var(--text-primary)]">{formatPrice(rzpOrder.amountCents)} {rzpOrder.currency}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[var(--text-secondary)]">Order ID</span>
                <span className="font-mono text-[11px] text-[var(--text-primary)] truncate">{rzpOrder.orderId}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[var(--text-secondary)]">Customer ID</span>
                <span className="font-mono text-[11px] text-[var(--text-primary)] truncate">{rzpOrder.customerId}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[var(--text-secondary)]">Subscription ID</span>
                <span className="font-mono text-[11px] text-[var(--text-primary)] truncate">{rzpOrder.subscriptionId}</span>
              </div>
              {rzpOrder.gatewayStatus && (
                <div className="flex justify-between gap-2 pt-1 border-t border-[var(--border-subtle)]/50 text-[10px] text-[var(--text-muted)]">
                  <span>Sandbox API Status</span>
                  <span>
                    cust:{rzpOrder.gatewayStatus.customers} · ord:{rzpOrder.gatewayStatus.orders} · sub:{rzpOrder.gatewayStatus.subscriptions}
                  </span>
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={rzpBusy}
                onClick={() => handleVerifyRazorpay('failure')}
                className="py-2.5 px-3 rounded-full glass-subtle text-xs font-semibold text-[var(--accent-red-ink)] flex items-center justify-center gap-1.5 hover:bg-[var(--accent-red-soft)] disabled:opacity-60"
              >
                <XCircle className="w-3.5 h-3.5" /> Simulate Fail
              </button>
              <button
                type="button"
                disabled={rzpBusy}
                onClick={() => handleVerifyRazorpay('success')}
                className="py-2.5 px-3 rounded-full bg-[var(--primary)] text-[var(--primary-ink)] text-xs font-semibold flex items-center justify-center gap-1.5 hover:opacity-90 disabled:opacity-60"
              >
                <CheckCircle2 className="w-3.5 h-3.5" /> {rzpBusy ? 'Verifying…' : 'Simulate Pay'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
