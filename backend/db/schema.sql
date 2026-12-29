-- ShelfSense — Neon PostgreSQL Schema & Row-Level Security (RLS)
-- Database: neondb (Neon Managed Better Auth + Neon Data API)
-- Safe to run idempotently on a branch with Neon Auth & Data API enabled.

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

CREATE TABLE IF NOT EXISTS public.user_profiles (
  user_id text PRIMARY KEY DEFAULT (auth.user_id()),
  display_name text NOT NULL DEFAULT '',
  sex text NOT NULL DEFAULT 'male' CHECK (sex IN ('male', 'female')),
  age integer NOT NULL DEFAULT 28 CHECK (age BETWEEN 14 AND 120),
  height_cm integer NOT NULL DEFAULT 180 CHECK (height_cm BETWEEN 120 AND 240),
  weight_kg numeric(5,1) NOT NULL DEFAULT 78.0 CHECK (weight_kg BETWEEN 30 AND 250),
  activity text NOT NULL DEFAULT 'moderate' CHECK (activity IN ('low', 'moderate', 'high')),
  goal text NOT NULL DEFAULT 'cut' CHECK (goal IN ('cut', 'maintain', 'bulk')),
  calories integer NOT NULL DEFAULT 2150,
  protein integer NOT NULL DEFAULT 165,
  carbs integer NOT NULL DEFAULT 190,
  fat integer NOT NULL DEFAULT 62,
  tier text NOT NULL DEFAULT 'balanced' CHECK (tier IN ('saver', 'balanced', 'free')),
  restrictions jsonb NOT NULL DEFAULT '[]'::jsonb,
  dislikes jsonb NOT NULL DEFAULT '[]'::jsonb,
  theme_pref text NOT NULL DEFAULT 'light' CHECK (theme_pref IN ('light', 'dark', 'system')),
  completed boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.user_profiles
  ADD COLUMN IF NOT EXISTS theme_pref text NOT NULL DEFAULT 'light'
  CHECK (theme_pref IN ('light', 'dark', 'system'));

CREATE TABLE IF NOT EXISTS public.weekly_menus (
  user_id text PRIMARY KEY DEFAULT (auth.user_id()),
  overrides jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.shopping_carts (
  user_id text PRIMARY KEY DEFAULT (auth.user_id()),
  store text NOT NULL DEFAULT 'רמי לוי',
  brands jsonb NOT NULL DEFAULT '{}'::jsonb,
  removed jsonb NOT NULL DEFAULT '[]'::jsonb,
  extra_packs jsonb NOT NULL DEFAULT '{}'::jsonb,
  pantry_added jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.orna_state (
  user_id text PRIMARY KEY DEFAULT (auth.user_id()),
  chat_state jsonb NOT NULL DEFAULT '{}'::jsonb,
  a11y_prefs jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_user_profiles_updated_at ON public.user_profiles;
CREATE TRIGGER trg_user_profiles_updated_at
  BEFORE UPDATE ON public.user_profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_weekly_menus_updated_at ON public.weekly_menus;
CREATE TRIGGER trg_weekly_menus_updated_at
  BEFORE UPDATE ON public.weekly_menus
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_shopping_carts_updated_at ON public.shopping_carts;
CREATE TRIGGER trg_shopping_carts_updated_at
  BEFORE UPDATE ON public.shopping_carts
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_orna_state_updated_at ON public.orna_state;
CREATE TRIGGER trg_orna_state_updated_at
  BEFORE UPDATE ON public.orna_state
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

REVOKE ALL ON public.user_profiles, public.weekly_menus, public.shopping_carts, public.orna_state FROM PUBLIC, anonymous;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_profiles, public.weekly_menus, public.shopping_carts, public.orna_state TO authenticated;

ALTER TABLE public.user_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_profiles FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS user_profiles_own ON public.user_profiles;
CREATE POLICY user_profiles_own ON public.user_profiles
  FOR ALL TO authenticated
  USING (user_id = auth.user_id())
  WITH CHECK (user_id = auth.user_id());

ALTER TABLE public.weekly_menus ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.weekly_menus FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS weekly_menus_own ON public.weekly_menus;
CREATE POLICY weekly_menus_own ON public.weekly_menus
  FOR ALL TO authenticated
  USING (user_id = auth.user_id())
  WITH CHECK (user_id = auth.user_id());

ALTER TABLE public.shopping_carts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shopping_carts FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS shopping_carts_own ON public.shopping_carts;
CREATE POLICY shopping_carts_own ON public.shopping_carts
  FOR ALL TO authenticated
  USING (user_id = auth.user_id())
  WITH CHECK (user_id = auth.user_id());

ALTER TABLE public.orna_state ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orna_state FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS orna_state_own ON public.orna_state;
CREATE POLICY orna_state_own ON public.orna_state
  FOR ALL TO authenticated
  USING (user_id = auth.user_id())
  WITH CHECK (user_id = auth.user_id());

-- Household connections. Only the backend reads and writes these tables: the browser roles
-- get no privileges and there is no RLS policy, so the Neon Data API cannot reach them.
CREATE TABLE IF NOT EXISTS public.household_invites (
  token text PRIMARY KEY,
  inviter_id text NOT NULL,
  rel text NOT NULL CHECK (rel IN ('partner', 'roommate', 'family')),
  created_at timestamptz NOT NULL DEFAULT now(),
  used_at timestamptz
);

CREATE TABLE IF NOT EXISTS public.household_links (
  id text PRIMARY KEY,
  user_a text NOT NULL,
  user_b text NOT NULL,
  rel text NOT NULL CHECK (rel IN ('partner', 'roommate', 'family')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_a, user_b),
  CHECK (user_a <> user_b)
);
CREATE INDEX IF NOT EXISTS household_links_user_b ON public.household_links (user_b);

REVOKE ALL ON public.household_invites, public.household_links FROM PUBLIC, anonymous, authenticated;
ALTER TABLE public.household_invites ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.household_links ENABLE ROW LEVEL SECURITY;

-- Progress tracking: weekly shopping/menu snapshots & body-weight check-ins (backend-only access).
CREATE TABLE IF NOT EXISTS public.weekly_snapshots (
  id text PRIMARY KEY,
  user_id text NOT NULL,
  week_start date NOT NULL,
  store text NOT NULL DEFAULT 'רמי לוי',
  tier text NOT NULL CHECK (tier IN ('saver', 'balanced', 'free')),
  people integer NOT NULL DEFAULT 1 CHECK (people BETWEEN 1 AND 8),
  budget numeric(8,2) NOT NULL CHECK (budget > 0 AND budget <= 20000),
  cart_total numeric(8,2) NOT NULL CHECK (cart_total >= 0 AND cart_total <= 20000),
  alt_store_total numeric(8,2) NOT NULL DEFAULT 0 CHECK (alt_store_total >= 0 AND alt_store_total <= 20000),
  item_count integer NOT NULL DEFAULT 0 CHECK (item_count BETWEEN 0 AND 500),
  pack_count integer NOT NULL DEFAULT 0 CHECK (pack_count BETWEEN 0 AND 1000),
  calories_target integer NOT NULL CHECK (calories_target BETWEEN 800 AND 8000),
  protein_target integer NOT NULL CHECK (protein_target BETWEEN 20 AND 500),
  menu_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  note text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, week_start)
);
CREATE INDEX IF NOT EXISTS weekly_snapshots_user_week ON public.weekly_snapshots (user_id, week_start DESC);

CREATE TABLE IF NOT EXISTS public.weight_logs (
  id text PRIMARY KEY,
  user_id text NOT NULL,
  logged_on date NOT NULL,
  weight_kg numeric(5,1) NOT NULL CHECK (weight_kg BETWEEN 30 AND 250),
  goal text NOT NULL DEFAULT 'cut' CHECK (goal IN ('cut', 'maintain', 'bulk')),
  note text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, logged_on)
);
CREATE INDEX IF NOT EXISTS weight_logs_user_date ON public.weight_logs (user_id, logged_on DESC);

REVOKE ALL ON public.weekly_snapshots, public.weight_logs FROM PUBLIC, anonymous, authenticated;
ALTER TABLE public.weekly_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.weight_logs ENABLE ROW LEVEL SECURITY;

-- Personal cookbook: per-user favorite dishes, 1-5 ratings, personal notes, and cook counter (backend-only).
CREATE TABLE IF NOT EXISTS public.cookbook_entries (
  user_id text NOT NULL,
  dish_id text NOT NULL,
  favorite boolean NOT NULL DEFAULT false,
  rating integer CHECK (rating IS NULL OR rating BETWEEN 1 AND 5),
  note text NOT NULL DEFAULT '' CHECK (char_length(note) <= 300),
  cooked_count integer NOT NULL DEFAULT 0 CHECK (cooked_count BETWEEN 0 AND 999),
  last_cooked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, dish_id)
);
CREATE INDEX IF NOT EXISTS cookbook_entries_user_fav
  ON public.cookbook_entries (user_id, favorite, updated_at DESC);

DROP TRIGGER IF EXISTS trg_cookbook_entries_updated_at ON public.cookbook_entries;
CREATE TRIGGER trg_cookbook_entries_updated_at
  BEFORE UPDATE ON public.cookbook_entries
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

REVOKE ALL ON public.cookbook_entries FROM PUBLIC, anonymous, authenticated;
ALTER TABLE public.cookbook_entries ENABLE ROW LEVEL SECURITY;
