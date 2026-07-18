CREATE TABLE IF NOT EXISTS sessions (
  id SERIAL PRIMARY KEY,
  start_time TIMESTAMP DEFAULT now(),
  end_time TIMESTAMP
);

-- Single-row config table: DAILY_GOAL_MINUTES/DAILY_MINIMUM_MINUTES env vars
-- only ever seed this on first run (see backend/index.js) — after that,
-- editing them in the Settings dialog writes here, not to the container's
-- environment.
CREATE TABLE IF NOT EXISTS settings (
  id INTEGER PRIMARY KEY DEFAULT 1,
  daily_goal_minutes INTEGER NOT NULL,
  daily_minimum_minutes INTEGER NOT NULL,
  goal_text TEXT,
  target_date DATE,
  current_topic TEXT,
  CONSTRAINT settings_singleton CHECK (id = 1)
);

-- Caches the last set of generated AI insights alongside a fingerprint of
-- the exact facts that produced them (see backend/index.js) — a request
-- whose facts match this fingerprint skips the LLM call entirely instead of
-- regenerating identical text from scratch.
CREATE TABLE IF NOT EXISTS insights_cache (
  id INTEGER PRIMARY KEY DEFAULT 1,
  facts_key TEXT NOT NULL,
  insights JSONB NOT NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT now(),
  CONSTRAINT insights_cache_singleton CHECK (id = 1)
);
