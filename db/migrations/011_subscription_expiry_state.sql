-- Migration 011: Subscription expiry state ('expired') and fast expiry sweep index
ALTER TABLE subscriptions DROP CONSTRAINT IF EXISTS subscriptions_status_check;
ALTER TABLE subscriptions
  ADD CONSTRAINT subscriptions_status_check
  CHECK (status IN ('active', 'trialing', 'past_due', 'canceled', 'expired'));

CREATE INDEX IF NOT EXISTS idx_subscriptions_expiring
  ON subscriptions (current_period_end ASC)
  WHERE plan_tier <> 'free' AND current_period_end IS NOT NULL;
