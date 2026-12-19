-- Migration 008: Subscriptions (3-tier), RBAC Mentor role, Usage Quotas,
-- Company Prep Tracks, Cheat Sheets, Progress Tracking, XP Ledger & Global Leaderboard

-- 1. Extend users table with mentor role, leaderboard privacy & gamification stats
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check;
ALTER TABLE users
  ADD CONSTRAINT users_role_check CHECK (role IN ('user', 'mentor', 'admin'));

ALTER TABLE users ADD COLUMN IF NOT EXISTS display_handle TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS show_on_leaderboard BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS target_company_slug TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS xp_total INT NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN IF NOT EXISTS streak_days INT NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN IF NOT EXISTS longest_streak INT NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN IF NOT EXISTS last_active_date DATE;

CREATE UNIQUE INDEX IF NOT EXISTS idx_users_display_handle_lower
  ON users (LOWER(display_handle))
  WHERE display_handle IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_users_leaderboard
  ON users (show_on_leaderboard, xp_total DESC, streak_days DESC);

-- 2. Subscriptions (1 active record per user; defaults to 'free' when absent)
CREATE TABLE IF NOT EXISTS subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  plan_tier TEXT NOT NULL DEFAULT 'free' CHECK (plan_tier IN ('free', 'pro', 'elite')),
  billing_cycle TEXT NOT NULL DEFAULT 'none' CHECK (billing_cycle IN ('none', 'monthly', 'annual')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'trialing', 'past_due', 'canceled')),
  provider TEXT NOT NULL DEFAULT 'demo' CHECK (provider IN ('demo', 'stripe', 'admin_grant')),
  provider_customer_id TEXT,
  provider_subscription_id TEXT,
  current_period_start TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  current_period_end TIMESTAMPTZ,
  cancel_at_period_end BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_subscriptions_tier_status ON subscriptions (plan_tier, status);

-- 3. Idempotent Billing Events & Invoice History
CREATE TABLE IF NOT EXISTS billing_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_key TEXT UNIQUE NOT NULL,
  user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  subscription_id UUID REFERENCES subscriptions(id) ON DELETE SET NULL,
  event_type TEXT NOT NULL, -- 'checkout_completed', 'plan_changed', 'canceled', 'admin_grant', 'webhook_received'
  plan_tier TEXT NOT NULL DEFAULT 'free',
  billing_cycle TEXT NOT NULL DEFAULT 'none',
  amount_cents INT NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'USD',
  provider TEXT NOT NULL DEFAULT 'demo',
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_billing_events_user ON billing_events (user_id, created_at DESC);

-- 4. Atomic Daily / Weekly Quota Usage Counters
CREATE TABLE IF NOT EXISTS usage_daily (
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  usage_date DATE NOT NULL,
  metric TEXT NOT NULL, -- 'chat_messages', 'vision_images', 'coach_runs', 'brief_runs', 'sandbox_runs', 'advisor_runs', 'github_syncs'
  used INT NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, usage_date, metric)
);

CREATE INDEX IF NOT EXISTS idx_usage_daily_date ON usage_daily (usage_date DESC, metric);

-- 5. Company Preparation Profiles
CREATE TABLE IF NOT EXISTS companies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  tagline TEXT NOT NULL DEFAULT '',
  accent_color TEXT NOT NULL DEFAULT '#80C9CB',
  min_plan TEXT NOT NULL DEFAULT 'free' CHECK (min_plan IN ('free', 'pro', 'elite')),
  display_order INT NOT NULL DEFAULT 100,
  interview_rounds JSONB NOT NULL DEFAULT '[]'::jsonb,
  topic_weights JSONB NOT NULL DEFAULT '{}'::jsonb,
  focus_summary TEXT NOT NULL DEFAULT '',
  tips JSONB NOT NULL DEFAULT '[]'::jsonb,
  time_complexity_bar TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. Company-Specific Training Questions (linked to real dsa_problems rows)
CREATE TABLE IF NOT EXISTS company_questions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_slug TEXT NOT NULL REFERENCES companies(slug) ON DELETE CASCADE,
  problem_key TEXT NOT NULL REFERENCES dsa_problems(problem_key) ON DELETE CASCADE,
  round_type TEXT NOT NULL DEFAULT 'onsite_dsa'
    CHECK (round_type IN ('online_assessment', 'phone_screen', 'onsite_dsa', 'system_coding')),
  priority TEXT NOT NULL DEFAULT 'high' CHECK (priority IN ('must_do', 'high', 'bonus')),
  frequency_tier TEXT NOT NULL DEFAULT 'core' CHECK (frequency_tier IN ('core', 'frequent', 'stretch')),
  min_plan TEXT NOT NULL DEFAULT 'free' CHECK (min_plan IN ('free', 'pro', 'elite')),
  company_note TEXT NOT NULL DEFAULT '',
  sort_order INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (company_slug, problem_key)
);

CREATE INDEX IF NOT EXISTS idx_company_questions_company ON company_questions (company_slug, sort_order, priority);

-- 7. Curated Algorithm Pattern & Company-Specific Cheat Sheets
CREATE TABLE IF NOT EXISTS cheat_sheets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT UNIQUE NOT NULL,
  title TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'pattern' CHECK (category IN ('pattern', 'company', 'checklist')),
  company_slug TEXT REFERENCES companies(slug) ON DELETE SET NULL,
  topics JSONB NOT NULL DEFAULT '[]'::jsonb,
  min_plan TEXT NOT NULL DEFAULT 'free' CHECK (min_plan IN ('free', 'pro', 'elite')),
  summary TEXT NOT NULL DEFAULT '',
  content_md TEXT NOT NULL,
  complexity_table JSONB NOT NULL DEFAULT '[]'::jsonb,
  read_minutes INT NOT NULL DEFAULT 5,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_cheat_sheets_category ON cheat_sheets (category, min_plan);

-- 8. User Progress per Company Question
CREATE TABLE IF NOT EXISTS user_company_progress (
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  company_slug TEXT NOT NULL REFERENCES companies(slug) ON DELETE CASCADE,
  problem_key TEXT NOT NULL REFERENCES dsa_problems(problem_key) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'todo' CHECK (status IN ('todo', 'in_progress', 'solved')),
  confidence INT NOT NULL DEFAULT 3 CHECK (confidence BETWEEN 1 AND 5),
  notes TEXT NOT NULL DEFAULT '',
  solved_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, company_slug, problem_key)
);

CREATE INDEX IF NOT EXISTS idx_user_company_progress_user ON user_company_progress (user_id, company_slug, status);

-- 9. Idempotent XP Ledger for Anti-Farming Global Leaderboard
CREATE TABLE IF NOT EXISTS user_xp_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  event_key TEXT UNIQUE NOT NULL,
  event_type TEXT NOT NULL, -- 'problem_solved', 'coach_completed', 'quiz_completed', 'submission_saved', 'advisor_completed', 'streak_bonus'
  xp INT NOT NULL CHECK (xp > 0 AND xp <= 500),
  company_slug TEXT REFERENCES companies(slug) ON DELETE SET NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_user_xp_events_window ON user_xp_events (created_at DESC, user_id);
CREATE INDEX IF NOT EXISTS idx_user_xp_events_company ON user_xp_events (company_slug, created_at DESC) WHERE company_slug IS NOT NULL;
