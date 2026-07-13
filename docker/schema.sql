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
  CONSTRAINT settings_singleton CHECK (id = 1)
);
