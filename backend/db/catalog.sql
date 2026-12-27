-- Recipe and product catalog. Only the backend reads it: RLS is on with no policies,
-- so the public Neon Data API cannot access these tables.
CREATE TABLE IF NOT EXISTS public.products (
  id text PRIMARY KEY,
  name text NOT NULL,
  category text NOT NULL CHECK (category IN ('fresh', 'pantry')),
  data jsonb NOT NULL
);

CREATE TABLE IF NOT EXISTS public.dishes (
  id text PRIMARY KEY,
  name text NOT NULL,
  type text NOT NULL CHECK (type IN ('anchor', 'quick', 'breakfast', 'backup')),
  tiers text[] NOT NULL,
  kcal integer NOT NULL,
  protein integer NOT NULL,
  prep_minutes integer NOT NULL,
  data jsonb NOT NULL
);

ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dishes ENABLE ROW LEVEL SECURITY;
