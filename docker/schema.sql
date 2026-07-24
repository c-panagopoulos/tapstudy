CREATE TABLE IF NOT EXISTS sessions (
  id SERIAL PRIMARY KEY,
  start_time TIMESTAMP DEFAULT now(),
  end_time TIMESTAMP
);

CREATE TABLE IF NOT EXISTS settings (
  id INTEGER PRIMARY KEY DEFAULT 1,
  daily_goal_minutes INTEGER NOT NULL,
  daily_minimum_minutes INTEGER NOT NULL,
  goal_text TEXT,
  target_date DATE,
  current_topic TEXT,
  CONSTRAINT settings_singleton CHECK (id = 1)
);

CREATE TABLE IF NOT EXISTS insights_cache (
  id INTEGER PRIMARY KEY DEFAULT 1,
  facts_key TEXT NOT NULL,
  insights JSONB NOT NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT now(),
  CONSTRAINT insights_cache_singleton CHECK (id = 1)
);

CREATE TABLE IF NOT EXISTS chart_description_cache (
  id INTEGER PRIMARY KEY DEFAULT 1,
  facts_key TEXT NOT NULL,
  description TEXT NOT NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT now(),
  CONSTRAINT chart_description_cache_singleton CHECK (id = 1)
);
