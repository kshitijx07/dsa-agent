-- Migration 010: Allow Razorpay Sandbox & live Razorpay providers in subscriptions.provider
ALTER TABLE subscriptions DROP CONSTRAINT IF EXISTS subscriptions_provider_check;
ALTER TABLE subscriptions
  ADD CONSTRAINT subscriptions_provider_check
  CHECK (provider IN ('demo', 'stripe', 'razorpay_sandbox', 'razorpay', 'admin_grant'));
