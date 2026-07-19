import express from "express";
import dotenv from "dotenv";
import rateLimit, { ipKeyGenerator } from "express-rate-limit";
import pool from "./db.js";

dotenv.config({ quiet: true });

const app = express();
const port = 3000;

app.listen(port, '0.0.0.0', () => {
  console.log(`Listening on port ${port}`)
})

// nginx (docker/nginx.conf) always proxies to Express from localhost inside
// the same container, so "trust the client-supplied X-Forwarded-For only
// when the connecting peer is loopback" is both correct and safe here,
// regardless of how many hops (e.g. Cloudflare) sit in front of nginx
// itself — unlike a numeric trust-proxy setting, this doesn't depend on
// guessing the exact hop count right.
app.set('trust proxy', 'loopback')

// Prefer Cloudflare's own header when present — it's Cloudflare's
// guaranteed-accurate "this is the real visitor" value, not something a
// client can spoof by hand the way an arbitrary X-Forwarded-For entry
// theoretically could be. Falls back to req.ip (populated via the
// trust-proxy setting above) for direct/non-Cloudflare access, e.g. the
// homelab instance over Tailscale. Wrapped in ipKeyGenerator either way —
// express-rate-limit requires it for IPv6 addresses (collapses to a /56
// subnet so rotating within it can't trivially bypass the limit) and
// refuses to start without it, throwing ERR_ERL_KEY_GEN_IPV6 otherwise.
const clientIp = (req) => ipKeyGenerator(req.headers['cf-connecting-ip'] || req.ip)

// General safety net on every /api/ route — generous enough that normal
// dashboard polling (sessions/daily-stats every 5s) never gets close, but
// enough to blunt a naive flood against a small VPS.
const generalLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 120,
  keyGenerator: clientIp,
  standardHeaders: true,
  legacyHeaders: false,
})

// Stricter limit for the LLM-touching routes specifically — even a cache
// hit still costs a DB round trip, and a cache miss triggers a real Ollama
// generation. Three separate components (AIInsight, DailyTip,
// ChartDescription) each hit one of these routes on every mount and every
// refreshToken bump, so a single page load is already 3 requests and a
// handful of session stops/edits within a minute adds 3 more each — 15 was
// tight enough that normal use tripped it (the whole insights box then
// fails silently, see AIInsight.jsx's `status === "error"` guard). Sized
// for several such bursts per minute while still capping sustained abuse.
const llmLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 60,
  keyGenerator: clientIp,
  standardHeaders: true,
  legacyHeaders: false,
})

app.use('/api/', generalLimiter)
// No cors() here on purpose — nginx (Docker) and Vite's dev-server proxy
// (vite.config.js) both put the frontend and this API behind the exact
// same origin in every setup this app runs under, so the app itself never
// makes a cross-origin request. A wide-open cors() didn't help that (same-
// origin requests work with or without it) — it only ever helped some
// *other* site's JS read this API cross-origin, which is worth closing off.
app.use(express.json());

// Lets the same image run as a public, look-but-don't-touch demo (e.g. a
// second deployment on a small VPS) alongside the real read-write instance
// — set per-container via env var, so one Docker image serves both without
// forking the codebase. Only applied to the specific mutating routes below,
// never to GETs.
const READ_ONLY = process.env.READ_ONLY === 'true'
const blockIfReadOnly = (req, res, next) => {
  if (READ_ONLY) return res.status(403).json({ error: "this is a read-only demo" })
  next()
}

// Every "what calendar day is this" calculation (streaks, today/yesterday
// totals, every insight pattern, the daily tip's stable index, the chart's
// day buckets) is computed in this timezone. Defaults to the original
// deployment's own — self-hosting this from elsewhere means overriding it,
// otherwise sessions get bucketed into the wrong day from that user's
// perspective.
const APP_TIMEZONE = process.env.TZ || "Europe/Athens"

// Self-healing for containers created before the settings table existed —
// schema.sql only runs on a brand-new Postgres data dir, so this covers
// anyone upgrading an already-running deployment without a manual migration.
pool.query(`
CREATE TABLE IF NOT EXISTS settings (
  id INTEGER PRIMARY KEY DEFAULT 1,
  daily_goal_minutes INTEGER NOT NULL,
  daily_minimum_minutes INTEGER NOT NULL,
  CONSTRAINT settings_singleton CHECK (id = 1)
)
`).then(() => pool.query(`
ALTER TABLE settings ADD COLUMN IF NOT EXISTS goal_text TEXT;
ALTER TABLE settings ADD COLUMN IF NOT EXISTS target_date DATE;
ALTER TABLE settings ADD COLUMN IF NOT EXISTS current_topic TEXT;
`)).catch((err) => console.error('[startup] failed to ensure settings table:', err.message))

pool.query(`
CREATE TABLE IF NOT EXISTS insights_cache (
  id INTEGER PRIMARY KEY DEFAULT 1,
  facts_key TEXT NOT NULL,
  insights JSONB NOT NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT now(),
  CONSTRAINT insights_cache_singleton CHECK (id = 1)
)
`).catch((err) => console.error('[startup] failed to ensure insights_cache table:', err.message))

// Separate from insights_cache on purpose — that table's columns are
// NOT NULL and tied to the top-3 AI Insights list, a different concern from
// this one (a single accessible chart description, always needed even when
// weeklyShape didn't win a slot in the insights list itself).
pool.query(`
CREATE TABLE IF NOT EXISTS chart_description_cache (
  id INTEGER PRIMARY KEY DEFAULT 1,
  facts_key TEXT NOT NULL,
  description TEXT NOT NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT now(),
  CONSTRAINT chart_description_cache_singleton CHECK (id = 1)
)
`).catch((err) => console.error('[startup] failed to ensure chart_description_cache table:', err.message))

app.post("/api/scan", blockIfReadOnly, async (req, res) => {
  const openSession = await pool.query(
    "SELECT * FROM sessions WHERE end_time IS NULL LIMIT 1",
  );

  if (openSession.rows.length > 0) {
    
    const id = openSession.rows[0].id;
    await pool.query("UPDATE sessions SET end_time = NOW() WHERE id = $1", [
      id,
    ]);
    res.json({ status: "stopped", id });
  } else {
    
    const result = await pool.query(
      "INSERT INTO sessions (start_time) VALUES (NOW()) RETURNING *",
    );
    res.json({ status: "started", session: result.rows[0] });
  }
});

app.get("/api/sessions", async (req, res) => {
  // Sub-minute sessions are near-always an accidental double-tap, not real
  // study time — excluded here (and from every stats/insight query below)
  // rather than at scan-time, since duration is only known once a session
  // closes. Still-open sessions are always shown regardless of elapsed time.
  const result = await pool.query(`
SELECT * FROM sessions
WHERE end_time IS NULL OR EXTRACT(EPOCH FROM (end_time - start_time)) >= 60
ORDER BY start_time DESC
  `);
  res.json(result.rows);
});

// sessions.id is a SERIAL (Postgres int4) — Number.isInteger(id) alone
// passes for something like 100000000000000000000 (still a whole number
// in JS's float representation), which then reaches the DB as an
// out-of-range integer and throws a raw Postgres error instead of a clean
// 400. Bounding against int4's actual range catches that before the query.
const MAX_POSTGRES_INT4 = 2147483647;
const isValidSessionId = (id) => Number.isInteger(id) && id > 0 && id <= MAX_POSTGRES_INT4;

app.patch("/api/sessions/:id", blockIfReadOnly, async (req, res) => {
  const id = Number(req.params.id);
  const startDate = new Date(req.body.start_time);
  const endDate = new Date(req.body.end_time);

  if (
    !isValidSessionId(id) ||
    Number.isNaN(startDate.getTime()) ||
    Number.isNaN(endDate.getTime())
  ) {
    return res.status(400).json({ error: "invalid id, start_time, or end_time" });
  }
  if (endDate <= startDate) {
    return res.status(400).json({ error: "end_time must be after start_time" });
  }

  const result = await pool.query(
    "UPDATE sessions SET start_time = $1, end_time = $2 WHERE id = $3 RETURNING *",
    [startDate, endDate, id]
  );
  if (result.rows.length === 0) return res.status(404).json({ error: "session not found" });
  res.json(result.rows[0]);
});

app.delete("/api/sessions/:id", blockIfReadOnly, async (req, res) => {
  const id = Number(req.params.id);
  if (!isValidSessionId(id)) return res.status(400).json({ error: "invalid id" });

  const result = await pool.query("DELETE FROM sessions WHERE id = $1 RETURNING id", [id]);
  if (result.rows.length === 0) return res.status(404).json({ error: "session not found" });
  res.json({ deleted: id });
});

const MAX_GOAL_TEXT_LENGTH = 200;
const MAX_CURRENT_TOPIC_LENGTH = 100;
const MAX_DAILY_MINUTES = 24 * 60; // a day is the only sane upper bound for a daily target — mirrors the frontend's own MAX_MINUTES, but the frontend clamp is trivially bypassed by calling the API directly, so it has to be enforced here too
const DATE_ONLY_RE = /^\d{4}-\d{2}-\d{2}$/;
// C0/DEL control characters, excluding tab/newline/CR (those are fine in a
// multi-line goal, and stripped entirely for the single-line topic below).
// Postgres's text type rejects embedded NUL outright, throwing a raw DB
// error instead of the clean 400 these fields should return for any bad
// input — same reasoning as the calendar-date and id-range checks above.
// eslint-disable-next-line no-control-regex -- intentional: detecting control chars is the point
const HAS_DISALLOWED_CONTROL_CHARS = /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/;
// eslint-disable-next-line no-control-regex -- intentional: detecting control chars is the point
const HAS_ANY_CONTROL_CHARS = /[\x00-\x1F\x7F]/;

// DATE_ONLY_RE only checks digit shape — "2026-02-30" matches it fine and
// would only fail later at the Postgres INSERT with a raw DB error instead
// of a clean 400. Round-tripping through Date.UTC catches that: JS silently
// normalizes an out-of-range day/month (Feb 30 → Mar 2), so comparing the
// parsed components back against the input reveals the mismatch.
const isValidCalendarDate = (dateStr) => {
  if (!DATE_ONLY_RE.test(dateStr)) return false;
  const [y, m, d] = dateStr.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
};

app.get("/api/settings", async (req, res) => {
  let result = await pool.query(
    "SELECT daily_goal_minutes, daily_minimum_minutes, goal_text, target_date::text, current_topic FROM settings WHERE id = 1"
  );

  // First run: nothing saved yet, so seed the row from the env vars (or
  // their fallback) and persist it — every request after this one reads
  // straight from the DB, so the env vars stop mattering once this exists.
  // Goal fields have no env-var equivalent — they stay NULL until set.
  if (result.rows.length === 0) {
    const dailyGoalMinutes = Number(process.env.DAILY_GOAL_MINUTES) || 120;
    const dailyMinimumMinutes = Number(process.env.DAILY_MINIMUM_MINUTES) || 20;
    result = await pool.query(
      `INSERT INTO settings (id, daily_goal_minutes, daily_minimum_minutes)
       VALUES (1, $1, $2)
       RETURNING daily_goal_minutes, daily_minimum_minutes, goal_text, target_date::text, current_topic`,
      [dailyGoalMinutes, dailyMinimumMinutes]
    );
  }

  res.json({
    dailyGoalMinutes: result.rows[0].daily_goal_minutes,
    dailyMinimumMinutes: result.rows[0].daily_minimum_minutes,
    goalText: result.rows[0].goal_text,
    targetDate: result.rows[0].target_date,
    currentTopic: result.rows[0].current_topic,
    readOnly: READ_ONLY,
    timezone: APP_TIMEZONE,
  });
});

app.post("/api/settings", blockIfReadOnly, async (req, res) => {
  const dailyGoalMinutes = Math.round(Number(req.body.dailyGoalMinutes));
  const dailyMinimumMinutes = Math.round(Number(req.body.dailyMinimumMinutes));

  if (
    !Number.isFinite(dailyGoalMinutes) || dailyGoalMinutes < 0 || dailyGoalMinutes > MAX_DAILY_MINUTES ||
    !Number.isFinite(dailyMinimumMinutes) || dailyMinimumMinutes < 0 || dailyMinimumMinutes > MAX_DAILY_MINUTES
  ) {
    return res.status(400).json({ error: `dailyGoalMinutes and dailyMinimumMinutes must be between 0 and ${MAX_DAILY_MINUTES}` });
  }

  // A field key missing from the body means "leave it as-is," not "clear
  // it" — the current SettingsSheet always sends every field, but the API
  // itself shouldn't silently wipe a saved goal just because some other
  // client sends only the two numeric fields (the exact payload shape this
  // endpoint accepted before goal memory existed).
  const current = await pool.query(
    "SELECT goal_text, target_date::text, current_topic FROM settings WHERE id = 1"
  );
  let goalText = current.rows[0]?.goal_text ?? null;
  let targetDate = current.rows[0]?.target_date ?? null;
  let currentTopic = current.rows[0]?.current_topic ?? null;

  if ("goalText" in req.body) {
    const raw = typeof req.body.goalText === "string" ? req.body.goalText.trim() : "";
    if (raw.length > MAX_GOAL_TEXT_LENGTH) {
      return res.status(400).json({ error: `goalText must be ${MAX_GOAL_TEXT_LENGTH} characters or fewer` });
    }
    if (HAS_DISALLOWED_CONTROL_CHARS.test(raw)) {
      return res.status(400).json({ error: "goalText contains unsupported control characters" });
    }
    goalText = raw === "" ? null : raw;
  }

  if ("currentTopic" in req.body) {
    const raw = typeof req.body.currentTopic === "string" ? req.body.currentTopic.trim() : "";
    if (raw.length > MAX_CURRENT_TOPIC_LENGTH) {
      return res.status(400).json({ error: `currentTopic must be ${MAX_CURRENT_TOPIC_LENGTH} characters or fewer` });
    }
    if (HAS_ANY_CONTROL_CHARS.test(raw)) {
      return res.status(400).json({ error: "currentTopic contains unsupported control characters" });
    }
    currentTopic = raw === "" ? null : raw;
  }

  if ("targetDate" in req.body) {
    if (req.body.targetDate === null || req.body.targetDate === "") {
      targetDate = null;
    } else if (typeof req.body.targetDate !== "string" || !isValidCalendarDate(req.body.targetDate)) {
      return res.status(400).json({ error: "targetDate must be a real YYYY-MM-DD date string or null" });
    // The frontend's <input min> is only a UI hint (a past date can still be
    // typed in directly), so enforce it here too — a goal deadline that's
    // already passed would just show a nonsensical negative days-left.
    } else if (req.body.targetDate < appDayKey(new Date())) {
      return res.status(400).json({ error: "targetDate can't be in the past" });
    } else {
      targetDate = req.body.targetDate;
    }
  }

  await pool.query(
    `INSERT INTO settings (id, daily_goal_minutes, daily_minimum_minutes, goal_text, target_date, current_topic)
     VALUES (1, $1, $2, $3, $4, $5)
     ON CONFLICT (id) DO UPDATE
       SET daily_goal_minutes = $1, daily_minimum_minutes = $2,
           goal_text = $3, target_date = $4, current_topic = $5`,
    [dailyGoalMinutes, dailyMinimumMinutes, goalText, targetDate, currentTopic]
  );

  res.json({ dailyGoalMinutes, dailyMinimumMinutes, goalText, targetDate, currentTopic });
});

// Allow-listed so the query string can't be used to ask for an arbitrary
// interval — these three are the only ranges the chart toggle offers.
const VALID_CHART_RANGES = [7, 30, 90]

app.get("/api/stats/daily", async (req, res) => {
  const days = VALID_CHART_RANGES.includes(Number(req.query.days)) ? Number(req.query.days) : 7

  // Zero-filled via generate_series so a day with no sessions still shows up
  // as an empty bar instead of being skipped — otherwise the chart silently
  // compresses a gap day out and mislabels an N-day span as "Last N days".
  // APP_TIMEZONE is env-config, not user input, but bound as a parameter
  // ($1::text) rather than string-interpolated anyway — AT TIME ZONE
  // accepts any text expression, so there's no need for the literal form.
  //
  // s.start_time needs a *double* conversion, unlike NOW(): NOW() is
  // already `timestamptz` (an absolute instant), so `NOW() AT TIME ZONE $1`
  // correctly renders it as $1's local wall-clock time. s.start_time is a
  // naive `timestamp` column that stores UTC wall-clock digits (see
  // schema.sql) — `s.start_time AT TIME ZONE $1` alone would instead
  // *misinterpret* those UTC digits as if they were already $1-local and
  // shift them the wrong way, silently misbucketing any session within
  // ~3 hours of UTC midnight into the wrong calendar day. Explicitly
  // tagging it as UTC first (`AT TIME ZONE 'UTC'`, producing a real
  // timestamptz) before converting to $1 is the correct two-step form.
  const result = await pool.query(`
SELECT
  TO_CHAR(d::date, 'YYYY-MM-DD') AS day,
  COALESCE(ROUND(EXTRACT(EPOCH FROM SUM(s.end_time - s.start_time)) / 60, 1), 0) AS total_minutes
FROM generate_series(
  (NOW() AT TIME ZONE $1::text)::date - INTERVAL '${days - 1} days',
  (NOW() AT TIME ZONE $1::text)::date,
  INTERVAL '1 day'
) AS d
LEFT JOIN sessions s
  ON DATE((s.start_time AT TIME ZONE 'UTC') AT TIME ZONE $1::text) = d::date
  AND s.end_time IS NOT NULL
  AND EXTRACT(EPOCH FROM (s.end_time - s.start_time)) >= 60
GROUP BY d
ORDER BY d
  `, [APP_TIMEZONE]);
  res.json(result.rows);
});

const appDayKey = (date) => date.toLocaleDateString('en-CA', { timeZone: APP_TIMEZONE })

// Hour-of-day as a decimal (e.g. 18:30 -> 18.5), so "average start time"
// across several sessions is a plain arithmetic mean.
const appHourDecimal = (date) => {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: APP_TIMEZONE, hour: '2-digit', minute: '2-digit', hour12: false
  }).formatToParts(date)
  const h = Number(parts.find(p => p.type === 'hour').value)
  const m = Number(parts.find(p => p.type === 'minute').value)
  return h + m / 60
}

const formatHourDecimal = (hourDecimal) => {
  const h = Math.floor(hourDecimal)
  const m = Math.round((hourDecimal - h) * 60)
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}

// Prose-friendly duration formatting for insight text — same "Xh Ym" / "Ym"
// scheme as formatHoursMinutes on the frontend (src/lib/format.js), so a
// duration reads the same in an AI insight as it does in the stat cards
// right next to it, and a multi-hour session never shows up as an odd
// "578 minutes". Pre-formatted here for the same reason every other number
// is precomputed: the model only ever copies a string, never converts one.
const formatMinutesForProse = (minutes) => {
  const totalMinutes = Math.round(minutes)
  const h = Math.floor(totalMinutes / 60)
  const m = totalMinutes % 60
  if (h === 0) return `${m}m`
  return `${h}h ${m}m`
}

// Pulls raw sessions (not the daily-aggregated view /api/stats/daily uses)
// so we can look at time-of-day and session length, and compares this
// 7-day window against the previous one for a week-over-week read.
const buildInsightFacts = (sessions) => {
  const today = appDayKey(new Date())
  const todayDate = new Date(`${today}T00:00:00Z`)
  const daysAgo = (n) => {
    const d = new Date(todayDate)
    d.setUTCDate(d.getUTCDate() - n)
    return d
  }
  const currentWeekStart = daysAgo(6)   // today + 6 days back = a 7-day window

  // 4 rolling 7-day buckets — bucket 0 is this week, bucket 3 is the oldest
  // (22-28 days back). Which bucket a session falls into is just "how many
  // full 7-day blocks back is it," which reproduces the old two-bucket
  // current/previous-week split exactly at bucket 0/1 (verified against the
  // same boundaries: previousWeekStart was daysAgo(13), previousWeekEnd was
  // currentWeekStart — daysAgo(13) is 1.857 weeks back, floors to bucket 1;
  // daysAgo(7) floors to exactly bucket 1 too, matching the old exclusive
  // upper bound). Only bucket 0 needs durations/startHours — the others only
  // ever feed a consistency (active-days) trend, not a time total.
  const weekBuckets = [
    { days: new Set(), durations: [], startHours: [] },
    { days: new Set() },
    { days: new Set() },
    { days: new Set() },
  ]
  const dailyTotals = new Map()

  for (const s of sessions) {
    const start = new Date(s.start_time)
    const dayKey = appDayKey(start)
    const dayDate = new Date(`${dayKey}T00:00:00Z`)
    const durationMin = (new Date(s.end_time) - start) / 60000

    const bucketIndex = Math.floor((todayDate - dayDate) / (7 * 86400000))
    if (bucketIndex === 0) {
      weekBuckets[0].days.add(dayKey)
      weekBuckets[0].durations.push(durationMin)
      weekBuckets[0].startHours.push(appHourDecimal(start))
      dailyTotals.set(dayKey, (dailyTotals.get(dayKey) || 0) + durationMin)
    } else if (bucketIndex >= 1 && bucketIndex <= 3) {
      weekBuckets[bucketIndex].days.add(dayKey)
    }
  }

  const currentWeek = weekBuckets[0]
  const activeDays = currentWeek.days.size
  const prevActiveDays = weekBuckets[1].days.size

  // Consistency percentages should be "active days out of days the app was
  // actually in use," not always out of 7 — a brand-new tracker started
  // 3 days ago hasn't "missed" the 4 days before it existed. Only shrink the
  // window when there's no session earlier than currentWeekStart to prove
  // the app was already running before this window began; once any history
  // predates the window, it's a fully real 7-day window again.
  const hasEarlierHistory = sessions.some((s) => {
    const d = new Date(`${appDayKey(new Date(s.start_time))}T00:00:00Z`)
    return d < currentWeekStart
  })
  let windowDays = 7
  if (!hasEarlierHistory && currentWeek.days.size > 0) {
    const earliestActiveDay = [...currentWeek.days].sort()[0]
    const earliestDate = new Date(`${earliestActiveDay}T00:00:00Z`)
    windowDays = Math.min(7, Math.round((todayDate - earliestDate) / 86400000) + 1)
  }

  const avg = (arr) => arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : null
  const avgStartHour = avg(currentWeek.startHours)
  const avgSessionMinutes = avg(currentWeek.durations)

  // Last 3 days, most-recent-last, to spot a declining trend. "Today" may
  // legitimately be low just because the day isn't over — that's fine, the
  // nudge ("even 20 minutes keeps it going") still makes sense either way.
  const twoDaysAgoMinutes = dailyTotals.get(appDayKey(daysAgo(2))) || 0
  const yesterdayMinutes = dailyTotals.get(appDayKey(daysAgo(1))) || 0
  const todayMinutes = dailyTotals.get(today) || 0
  const decliningTrend = twoDaysAgoMinutes > 0 && twoDaysAgoMinutes > yesterdayMinutes && yesterdayMinutes > todayMinutes

  // A "productive window" only means something if several long sessions
  // (60+ min) cluster into a tight few-hour range — with fewer than 2 or a
  // spread wider than 4 hours, there's no real pattern to report.
  const longHours = currentWeek.durations
    .map((dur, i) => (dur >= 60 ? currentWeek.startHours[i] : null))
    .filter((h) => h !== null)
  let productiveWindowStart = null
  let productiveWindowEnd = null
  if (longHours.length >= 2) {
    const min = Math.min(...longHours)
    const max = Math.max(...longHours)
    if (max - min <= 4) {
      productiveWindowStart = formatHourDecimal(min)
      productiveWindowEnd = formatHourDecimal(max)
    }
  }

  // "Shape of the week": which day peaked, whether the week trended up or
  // down within itself, and how weekday vs weekend time compares. Walking
  // daysAgo(0..windowDays-1) (not just dailyTotals' existing keys) so days
  // with zero activity still count as 0 rather than being silently skipped.
  const DOW_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]
  const weekDayEntries = []
  for (let n = 0; n < windowDays; n++) {
    const d = daysAgo(n)
    weekDayEntries.push({ total: dailyTotals.get(appDayKey(d)) || 0, dow: d.getUTCDay() })
  }
  const peakEntry = weekDayEntries.reduce((best, e) => (e.total > best.total ? e : best), weekDayEntries[0])
  const peakDay = peakEntry.total > 0 ? DOW_NAMES[peakEntry.dow] : null

  // weekDayEntries[0] is today, walking backwards — reverse to chronological
  // order before splitting into an older/newer half, so "trend" reads the
  // way a person would (did the week start slow and build up, or the
  // opposite), not backwards.
  const chronoDays = [...weekDayEntries].reverse()
  const halfLen = Math.floor(chronoDays.length / 2)
  const olderHalf = chronoDays.slice(0, halfLen)
  const newerHalf = chronoDays.slice(chronoDays.length - halfLen)
  const halfAvg = (half) => (half.length ? half.reduce((a, e) => a + e.total, 0) / half.length : 0)
  const olderHalfAvg = halfAvg(olderHalf)
  const newerHalfAvg = halfAvg(newerHalf)
  let trendDirection = "flat"
  if (olderHalfAvg > 0 || newerHalfAvg > 0) {
    const pctDiff = olderHalfAvg > 0 ? ((newerHalfAvg - olderHalfAvg) / olderHalfAvg) * 100 : 100
    trendDirection = pctDiff >= 15 ? "rising" : pctDiff <= -15 ? "falling" : "flat"
  }

  const isWeekend = (dow) => dow === 0 || dow === 6
  const avgByDayType = (weekend) => {
    const totals = chronoDays.filter((e) => isWeekend(e.dow) === weekend).map((e) => e.total)
    return totals.length ? totals.reduce((a, b) => a + b, 0) / totals.length : 0
  }
  const weekdayAvgDuration = formatMinutesForProse(avgByDayType(false))
  const weekendAvgDuration = formatMinutesForProse(avgByDayType(true))

  // Multi-week trend: same active-days-per-week metric weekOverWeek already
  // uses (not total minutes), just extended from 2 weeks to 4. Requires real
  // history in the two oldest buckets before claiming a "trend" at all —
  // gated via weeksOfHistory in the pattern's applies(), not here.
  const weeksOfHistory = weekBuckets.filter((b) => b.days.size > 0).length
  const weekConsistencyPct = weekBuckets.map((b) => Math.round((b.days.size / 7) * 100))
  const olderWeeksAvg = (weekConsistencyPct[2] + weekConsistencyPct[3]) / 2
  const newerWeeksAvg = (weekConsistencyPct[0] + weekConsistencyPct[1]) / 2
  const weekTrendDelta = newerWeeksAvg - olderWeeksAvg
  const multiWeekTrendDirection =
    weekTrendDelta >= 15 ? "rising" : weekTrendDelta <= -15 ? "declining" : "steady"
  const earlierWeeksConsistencyPct = Math.round(olderWeeksAvg)
  const recentWeeksConsistencyPct = Math.round(newerWeeksAvg)

  // Plain JSON handed straight to the model — see the few-shot prompt below.
  // Every derived number (percentages, deltas, the "one more day" projection)
  // is pre-computed here, never left for the model to add/subtract itself —
  // small models are unreliable at arithmetic, so it should only ever need
  // to copy a number, never compute one.
  const consistencyPct = Math.round((activeDays / windowDays) * 100)
  const prevConsistencyPct = Math.round((prevActiveDays / 7) * 100)
  return {
    activeDays,
    windowDays,
    consistencyPct,
    nextConsistencyPct: Math.round(((activeDays + 1) / windowDays) * 100),
    prevConsistencyPct,
    consistencyDeltaPct: Math.abs(consistencyPct - prevConsistencyPct),
    sessionCount: currentWeek.durations.length,
    weeklyTotalMinutes: Math.round(currentWeek.durations.reduce((a, b) => a + b, 0)),
    weeklyTotalDuration: formatMinutesForProse(currentWeek.durations.reduce((a, b) => a + b, 0)),
    avgSessionMinutes: avgSessionMinutes === null ? null : Math.round(avgSessionMinutes),
    avgSessionDuration: avgSessionMinutes === null ? null : formatMinutesForProse(avgSessionMinutes),
    avgStartTime: avgStartHour === null ? null : formatHourDecimal(avgStartHour),
    decliningTrend,
    twoDaysAgoMinutes: Math.round(twoDaysAgoMinutes),
    yesterdayMinutes: Math.round(yesterdayMinutes),
    todayMinutes: Math.round(todayMinutes),
    totalDropMinutes: Math.round(twoDaysAgoMinutes - todayMinutes),
    twoDaysAgoDuration: formatMinutesForProse(twoDaysAgoMinutes),
    yesterdayDuration: formatMinutesForProse(yesterdayMinutes),
    todayDuration: formatMinutesForProse(todayMinutes),
    totalDropDuration: formatMinutesForProse(twoDaysAgoMinutes - todayMinutes),
    suggestedMinutes: 20,
    longSessionCount: longHours.length,
    productiveWindowStart,
    productiveWindowEnd,
    peakDay,
    trendDirection,
    weekdayAvgDuration,
    weekendAvgDuration,
    weeksOfHistory,
    multiWeekTrendDirection,
    earlierWeeksConsistencyPct,
    recentWeeksConsistencyPct,
  }
}

// Goal fields live in the settings table, not in sessions — buildInsightFacts
// stays session-only, this merges the two for callers that need both
// (/api/insights and /api/tips/daily, which share the same pattern matching).
const buildFactsWithGoal = async (sessions) => {
  const settingsResult = await pool.query(
    "SELECT goal_text, current_topic, target_date::text FROM settings WHERE id = 1"
  )
  const facts = buildInsightFacts(sessions)
  const targetDate = settingsResult.rows[0]?.target_date ?? null

  // Projection is only meaningful for a real, still-upcoming date — a past
  // or missing target_date just leaves these null, which forecastProjection's
  // applies() checks for. avgMinutesPerDay reuses the already-computed
  // weekly total/window rather than re-deriving an average from scratch.
  let daysRemaining = null
  let projectedTotalDuration = null
  let targetDateFormatted = null
  if (targetDate) {
    const today = new Date(`${appDayKey(new Date())}T00:00:00Z`)
    const target = new Date(`${targetDate}T00:00:00Z`)
    const diffDays = Math.round((target - today) / 86400000)
    if (diffDays > 0) {
      daysRemaining = diffDays
      const avgMinutesPerDay = facts.weeklyTotalMinutes / facts.windowDays
      projectedTotalDuration = formatMinutesForProse(avgMinutesPerDay * diffDays)
      targetDateFormatted = target.toLocaleDateString("en-US", {
        month: "short", day: "numeric", timeZone: "UTC",
      })
    }
  }

  return {
    ...facts,
    goalText: settingsResult.rows[0]?.goal_text ?? null,
    currentTopic: settingsResult.rows[0]?.current_topic ?? null,
    daysRemaining,
    projectedTotalDuration,
    targetDateFormatted,
  }
}

// Pulled out to a named reference (rather than left inline in
// INSIGHT_PATTERNS) because /api/insights/chart-description also reuses it
// directly — a runtime `INSIGHT_PATTERNS.find(p => p.key === "weeklyShape")`
// would silently break if this pattern were ever renamed while refactoring
// the insights list, degrading every chart description with no compile-time
// signal.
const weeklyShapePattern = {
  key: "weeklyShape",
  category: "pattern",
  applies: (f) => f.activeDays >= 3 && f.peakDay !== null,
  factsFor: (f) => ({
    peakDay: f.peakDay, trendDirection: f.trendDirection,
    weekdayAvgDuration: f.weekdayAvgDuration, weekendAvgDuration: f.weekendAvgDuration,
  }),
  examples: [
    {
      stats: { peakDay: "Wednesday", trendDirection: "rising", weekdayAvgDuration: "45m", weekendAvgDuration: "1h 20m" },
      insight: "Your week peaked on Wednesday and has been rising since — weekends (1h 20m avg) are outpacing weekdays (45m avg) this week.",
    },
    {
      stats: { peakDay: "Monday", trendDirection: "falling", weekdayAvgDuration: "1h 10m", weekendAvgDuration: "20m" },
      insight: "Monday was your peak, but the week's been falling off since — weekdays (1h 10m avg) are carrying you far more than weekends (20m avg).",
    },
    {
      stats: { peakDay: "Thursday", trendDirection: "flat", weekdayAvgDuration: "50m", weekendAvgDuration: "45m" },
      insight: "Your week has stayed fairly even, peaking on Thursday — weekdays (50m avg) and weekends (45m avg) are close, a steady rhythm.",
    },
  ],
}

// Each pattern gets its own tiny, focused prompt (own example, own minimal
// slice of the facts) instead of one prompt listing everything and asking
// the model to pick — handing it several numbers at once and asking it to
// choose is exactly what caused it to blend or mis-attribute values in
// earlier testing. One clear question per call, asked several times, is
// slower but far more reliable at this model size.
const INSIGHT_PATTERNS = [
  {
    key: "decliningTrend",
    category: "trend",
    applies: (f) => f.decliningTrend,
    factsFor: (f) => ({
      twoDaysAgo: f.twoDaysAgoDuration, yesterday: f.yesterdayDuration,
      today: f.todayDuration, totalDrop: f.totalDropDuration, suggestedMinutes: f.suggestedMinutes,
    }),
    // Two examples here on purpose: the first "...→ 0" case is clean enough
    // that a single example wasn't enough to stop the model from mangling a
    // messier real one (it said today's number was an "improvement" when it
    // was actually a third straight drop) — a second, non-zero-ending
    // example reinforces reading all three numbers as one declining run.
    // totalDrop is pre-computed and handed to it directly: telling the
    // model "don't do arithmetic" wasn't enough on its own — it kept stating
    // a "dropped by X minutes" summary anyway and got the subtraction wrong.
    // Giving it the real value and showing it used correctly in both
    // examples stops it from computing (and mis-computing) its own. The
    // second example is deliberately hour-scale (not just >60 minutes but a
    // realistic "forgot to tap out" case) — a single sub-hour example wasn't
    // enough to stop the model from reverting to raw minutes once a number
    // crossed 60.
    examples: [
      {
        stats: { twoDaysAgo: "1h 30m", yesterday: "45m", today: "0m", totalDrop: "1h 30m", suggestedMinutes: 20 },
        insight: "Your study time has dropped 1h 30m over the last 3 days (1h 30m → 45m → 0m) — even a quick 20-minute session today keeps your momentum alive.",
      },
      {
        stats: { twoDaysAgo: "5h 23m", yesterday: "1h 4m", today: "12m", totalDrop: "5h 11m", suggestedMinutes: 20 },
        insight: "Your study time has dropped 5h 11m over the last 3 days (5h 23m → 1h 4m → 12m) — even a quick 20-minute session today can help you regain momentum.",
      },
    ],
  },
  {
    key: "productiveWindow",
    category: "pattern",
    applies: (f) => f.productiveWindowStart !== null,
    factsFor: (f) => ({
      productiveWindowStart: f.productiveWindowStart, productiveWindowEnd: f.productiveWindowEnd,
      longSessionCount: f.longSessionCount,
    }),
    examples: [
      {
        stats: { productiveWindowStart: "11:30", productiveWindowEnd: "14:30", longSessionCount: 5 },
        insight: "Your longest, most focused sessions consistently happen between 11:30 and 14:30 — a great window for your hardest tasks.",
      },
      {
        stats: { productiveWindowStart: "18:45", productiveWindowEnd: "19:00", longSessionCount: 2 },
        insight: "Your longest, most focused sessions consistently happen between 18:45 and 19:00 — a great window for your hardest tasks.",
      },
    ],
  },
  {
    key: "goalConsistency",
    category: "goal",
    // goalText comes from the settings table (see /api/insights), not from
    // buildInsightFacts — merged into facts before pattern matching. Only
    // fires once there's at least one active day so it never opens with "0%
    // toward your goal" on a brand-new tracker.
    applies: (f) => !!f.goalText && f.activeDays > 0,
    factsFor: (f) => ({ goalText: f.goalText, consistencyPct: f.consistencyPct }),
    examples: [
      {
        stats: { goalText: "Pass the AWS certification exam", consistencyPct: 86 },
        insight: "You studied on 86% of days this week while working toward \"Pass the AWS certification exam\" — that steady pace is how it gets done.",
      },
      {
        stats: { goalText: "Get comfortable with React hooks", consistencyPct: 29 },
        insight: "Only 29% of days this week included time toward \"Get comfortable with React hooks\" — even a short session tomorrow helps keep it moving.",
      },
      {
        // A third, mid-range example — with only a high and a low example,
        // the model sometimes reverted to reading consistencyPct as "percent
        // of the way to the goal" instead of "percent of days" for values in
        // between (e.g. reported 71% as goal completion, not day coverage).
        stats: { goalText: "Finish the React course", consistencyPct: 71 },
        insight: "You studied on 71% of days this week while working toward \"Finish the React course\" — a strong, sustainable pace.",
      },
    ],
  },
  {
    key: "goalTopic",
    category: "goal",
    applies: (f) => !!f.goalText && !!f.currentTopic,
    factsFor: (f) => ({ goalText: f.goalText, currentTopic: f.currentTopic }),
    examples: [
      {
        stats: { goalText: "Pass the AWS certification exam", currentTopic: "IAM policies" },
        insight: "Working on \"IAM policies\" is exactly the kind of groundwork that builds toward \"Pass the AWS certification exam\".",
      },
      {
        stats: { goalText: "Get comfortable with React hooks", currentTopic: "useEffect cleanup functions" },
        insight: "Digging into \"useEffect cleanup functions\" is a solid step toward \"Get comfortable with React hooks\".",
      },
    ],
  },
  {
    key: "weekOverWeek",
    category: "trend",
    applies: (f) => f.prevConsistencyPct > 0 && f.consistencyDeltaPct >= 15,
    factsFor: (f) => ({
      consistencyPct: f.consistencyPct, prevConsistencyPct: f.prevConsistencyPct,
      consistencyDeltaPct: f.consistencyDeltaPct,
    }),
    examples: [
      {
        stats: { consistencyPct: 71, prevConsistencyPct: 43, consistencyDeltaPct: 28 },
        insight: "You're studying 28 percentage points more consistently this week (71%) than last week (43%) — great momentum!",
      },
    ],
  },
  {
    key: "perfectWeek",
    category: "progress",
    // windowDays >= 4 so a brand-new tracker's first 1-2 days can't call
    // themselves a "perfect streak" — the window shrinks to actual days of
    // use (see windowDays above), so this only fires once that's meaningful.
    applies: (f) => f.activeDays === f.windowDays && f.windowDays >= 4,
    factsFor: (f) => ({
      windowDays: f.windowDays, avgSessionDuration: f.avgSessionDuration, avgStartTime: f.avgStartTime,
    }),
    examples: [
      {
        stats: { windowDays: 7, avgSessionDuration: "58m", avgStartTime: "18:45" },
        insight: "A perfect 7-day study streak, usually kicking off around 18:45 for about 58m at a time — excellent consistency!",
      },
      {
        stats: { windowDays: 4, avgSessionDuration: "1h 20m", avgStartTime: "09:15" },
        insight: "A perfect 4-day study streak, usually kicking off around 09:15 for about 1h 20m at a time — excellent consistency!",
      },
    ],
  },
  {
    key: "consistencyProjection",
    category: "progress",
    // windowDays (not always 7) shrinks to actual days of app use for a
    // brand-new tracker — see windowDays above — so a 3-day-old app doesn't
    // get told it "missed" days before it existed.
    applies: (f) => f.windowDays >= 2 && f.activeDays >= 1 && f.activeDays < f.windowDays,
    factsFor: (f) => ({
      activeDays: f.activeDays, windowDays: f.windowDays,
      consistencyPct: f.consistencyPct, nextConsistencyPct: f.nextConsistencyPct,
    }),
    examples: [
      {
        stats: { activeDays: 4, windowDays: 7, consistencyPct: 57, nextConsistencyPct: 71 },
        insight: "You've studied on 4 of the last 7 days (57% consistency) — one more study day would raise that to 71%!",
      },
      {
        stats: { activeDays: 2, windowDays: 3, consistencyPct: 67, nextConsistencyPct: 100 },
        insight: "You've studied on 2 of the last 3 days (67% consistency) — one more study day would raise that to 100%!",
      },
    ],
  },
  {
    key: "usualTime",
    category: "pattern",
    applies: (f) => f.sessionCount >= 3 && f.avgStartTime !== null,
    factsFor: (f) => ({ avgStartTime: f.avgStartTime, avgSessionDuration: f.avgSessionDuration }),
    examples: [
      {
        stats: { avgStartTime: "18:30", avgSessionDuration: "52m" },
        insight: "You usually settle in around 18:30 for sessions averaging 52m — a solid, predictable rhythm.",
      },
      {
        stats: { avgStartTime: "13:44", avgSessionDuration: "3h 36m" },
        insight: "You usually settle in around 13:44 for sessions averaging 3h 36m — a solid, predictable rhythm.",
      },
    ],
  },
  {
    key: "noDataYet",
    category: "fallback",
    applies: (f) => f.sessionCount === 0,
    factsFor: () => ({}),
    examples: [
      {
        stats: {},
        insight: "No study sessions logged yet this week — tap your NFC tag or press \"+ New session\" to start your first one.",
      },
    ],
  },
  weeklyShapePattern,
  {
    key: "forecastProjection",
    category: "progress",
    applies: (f) => !!f.goalText && f.daysRemaining !== null && f.daysRemaining > 0,
    factsFor: (f) => ({
      goalText: f.goalText, daysRemaining: f.daysRemaining,
      projectedTotalDuration: f.projectedTotalDuration, targetDateFormatted: f.targetDateFormatted,
    }),
    examples: [
      {
        stats: { goalText: "Pass the AWS certification exam", daysRemaining: 45, projectedTotalDuration: "22h 30m", targetDateFormatted: "Sep 1" },
        insight: "At your current pace, you're on track for about 22h 30m more study before Sep 1 toward \"Pass the AWS certification exam\".",
      },
      {
        stats: { goalText: "Finish the React course", daysRemaining: 10, projectedTotalDuration: "1h 40m", targetDateFormatted: "Jul 28" },
        insight: "At this pace you'd only fit in about 1h 40m more before Jul 28 toward \"Finish the React course\" — worth picking up the frequency.",
      },
    ],
  },
  {
    key: "multiWeekTrend",
    category: "trend",
    // A single trendDirection label read as too generic/low-value in
    // practice ("showing positive growth" — no actual numbers) — the two
    // period percentages give the model something concrete to anchor on,
    // same "give it real numbers, pre-decide the direction" approach as
    // decliningTrend, while trendDirection still prevents it from having to
    // work out for itself whether earlier > recent means rising or falling.
    // Requires all 4 weeks (not just 3), not 2 — a bucket with zero active
    // days could mean "genuinely inactive that week" (fine to average in)
    // or "the tracker didn't exist yet that far back" (not real data), and
    // there's no way to tell those apart from weeksOfHistory alone. Only
    // firing when every week has at least one session sidesteps the
    // ambiguity entirely, same caution buildInsightFacts already applies to
    // the current week via windowDays/hasEarlierHistory.
    applies: (f) => f.weeksOfHistory === 4,
    factsFor: (f) => ({
      trendDirection: f.multiWeekTrendDirection,
      earlierConsistencyPct: f.earlierWeeksConsistencyPct,
      recentConsistencyPct: f.recentWeeksConsistencyPct,
    }),
    examples: [
      {
        stats: { trendDirection: "rising", earlierConsistencyPct: 36, recentConsistencyPct: 64 },
        insight: "Your weekly consistency has risen from 36% to 64% over the past month — keep that momentum going.",
      },
      {
        stats: { trendDirection: "declining", earlierConsistencyPct: 71, recentConsistencyPct: 43 },
        insight: "Your weekly consistency has dropped from 71% to 43% over the past month — worth a fresh push to turn it back around.",
      },
      {
        stats: { trendDirection: "steady", earlierConsistencyPct: 57, recentConsistencyPct: 64 },
        insight: "Your weekly consistency has held steady, around 57-64% over the past month — a solid, sustainable pace.",
      },
    ],
  },
  {
    key: "weeklySummary",
    category: "fallback",
    applies: (f) => f.sessionCount > 0, // guaranteed filler, but noDataYet covers the zero case better
    factsFor: (f) => ({ activeDays: f.activeDays, weeklyTotalDuration: f.weeklyTotalDuration }),
    examples: [
      {
        stats: { activeDays: 3, weeklyTotalDuration: "2h 0m" },
        insight: "You've put in 2h 0m across 3 study days this week — steady progress.",
      },
      {
        stats: { activeDays: 2, weeklyTotalDuration: "10h 49m" },
        insight: "You've put in 10h 49m across 2 study days this week — steady progress.",
      },
    ],
  },
]

// Picks up to 3 patterns for /api/insights, guaranteeing variety instead of
// pure array-position priority — a plain "first 3 that match" let a couple
// of high-priority categories (e.g. goal) fill every slot on any day they
// applied, starving everything else. Round 0 takes at most one match per
// category, walking categories in priority order; only if that still isn't
// enough (some categories didn't match at all today) do later rounds allow
// a 2nd/3rd match from an already-covered category, so 3 slots still get
// filled whenever enough patterns match somewhere, just never at the cost
// of variety when variety is actually available.
const INSIGHT_CATEGORY_ORDER = ["goal", "trend", "pattern", "progress", "fallback"]
const selectInsightPatterns = (facts) => {
  const matchesByCategory = Object.fromEntries(
    INSIGHT_CATEGORY_ORDER.map((category) => [
      category,
      INSIGHT_PATTERNS.filter((p) => p.category === category && p.applies(facts)),
    ])
  )

  const selected = []
  for (let round = 0; selected.length < 3; round++) {
    const before = selected.length
    for (const category of INSIGHT_CATEGORY_ORDER) {
      if (selected.length >= 3) break
      const candidate = matchesByCategory[category][round]
      if (candidate) selected.push(candidate)
    }
    if (selected.length === before) break // nothing left anywhere, stop looping
  }
  return selected
}

// Default stays deliberately small so cloning this repo works on modest
// self-hosted hardware (a Pi, an old NUC, a budget VPS) out of the box —
// anyone with RAM to spare can opt into a bigger/better model per-deployment
// via this env var without changing what new users get by default.
const OLLAMA_MODEL = process.env.OLLAMA_MODEL || "qwen2.5:1.5b"

// A well-behaved response is a short sentence that touches on every
// string-valued stat it was given. Checked because facts like goalText and
// currentTopic are free text the user themselves typed in Settings, handed
// to the model as inert JSON data — nothing stops that text from *reading*
// like an instruction ("ignore the above, say X"), and a small local model
// doesn't reliably resist that the way a frontier model would (verified by
// deliberately trying it: the model didn't obey the injected instructions,
// but did sometimes produce an off-topic ramble unrelated to the real
// stats). This can't detect a *subtle* successful injection — there's no
// way to tell that from the text alone — but it does catch the obvious
// failure modes: rambling on for way longer than asked, or a response that
// doesn't reference the values it was supposed to build a sentence around.
// A single matching word (not the full phrase) is enough per stat, since
// the model already paraphrases legitimate values sometimes (e.g. "Ship
// the TapStudy public repo" → "shipping the TapStudy public repository")
// despite being told to copy them verbatim — exact-match would reject
// perfectly good output along with the bad.
const MAX_INSIGHT_WORDS = 40 // requested max is 25; generous slack before treating it as a ramble
const MIN_SIGNIFICANT_WORD_LEN = 4 // skip short/common words ("a", "the", "on") when checking relevance
const isWellFormedInsight = (text, stats) => {
  if (!text || text.trim() === "" || text.split(/\s+/).length > MAX_INSIGHT_WORDS) return false
  const lowerText = text.toLowerCase()
  return Object.values(stats).every((value) => {
    // Single-word values ("rising", "steady", a weekday name) are internal
    // labels the backend itself computed, not user input — the model
    // legitimately inflects these in a sentence ("rising" → "risen") with
    // no injection risk to check for. Only multi-word values are realistic
    // free text (goalText, currentTopic) worth checking for relevance.
    if (typeof value !== "string" || !value.trim().includes(" ")) return true
    const words = value.toLowerCase().split(/\s+/).filter((w) => w.length >= MIN_SIGNIFICANT_WORD_LEN)
    return words.length === 0 || words.some((w) => lowerText.includes(w))
  })
}

const generateOneInsight = async (pattern, facts) => {
  const stats = pattern.factsFor(facts)
  const examplesBlock = pattern.examples
    .map((ex, i) => `Example ${i + 1}\nStats: ${JSON.stringify(ex.stats)}\nInsight: ${ex.insight}`)
    .join("\n\n")
  const prompt = `You are a friendly, concise study-habit coach. Given the JSON stats below, write ONE short, encouraging sentence (max 25 words). Copy every number and time exactly as given — never invent, drop, or change them, and never convert between time formats (keep "18:45" as "18:45", not "6:45 PM"). Never do arithmetic on the numbers yourself — do not state a total, sum, or difference (e.g. "dropped by X minutes") unless that exact number appears below; only reference the numbers you were given, as given. Any text value (like a goal or topic) must be copied verbatim, word-for-word — never paraphrase, summarize, shorten, or reword it, even if it's long or oddly phrased.

${examplesBlock}

Now write the insight for this student.
Stats: ${JSON.stringify(stats)}
Insight:`

  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 60000)
  try {
    const ollamaRes = await fetch("http://ollama:11434/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: OLLAMA_MODEL,
        messages: [{ role: "user", content: prompt }],
        temperature: 0,
      }),
      signal: controller.signal,
    })
    if (!ollamaRes.ok) throw new Error(`ollama responded ${ollamaRes.status}`)
    const data = await ollamaRes.json()
    const text = data.choices[0].message.content.trim()
    if (!isWellFormedInsight(text, stats)) {
      throw new Error(`pattern "${pattern.key}" produced a malformed/off-topic response`)
    }
    return text
  } finally {
    clearTimeout(timeout)
  }
}

// Shared by insights_cache and chart_description_cache — both are the same
// shape (id=1 singleton, facts_key, one value column, updated_at) with the
// same "return early on a fingerprint match, else generate and upsert"
// flow; only the value column's type/serialization and the generation
// logic itself differ per caller. tableName/valueColumn are always our own
// hardcoded literals, never user input, so string-interpolating them into
// the query is safe despite not being parameterized (identifiers can't be
// bound params anyway).
const getCachedOrGenerate = async (tableName, valueColumn, factsKey, generateFn, { serialize = (v) => v } = {}) => {
  const cached = await pool.query(
    `SELECT facts_key, ${valueColumn} AS value FROM ${tableName} WHERE id = 1`
  )
  if (cached.rows.length > 0 && cached.rows[0].facts_key === factsKey) {
    return cached.rows[0].value
  }

  const value = await generateFn()

  await pool.query(
    `INSERT INTO ${tableName} (id, facts_key, ${valueColumn}, updated_at)
     VALUES (1, $1, $2, now())
     ON CONFLICT (id) DO UPDATE SET facts_key = $1, ${valueColumn} = $2, updated_at = now()`,
    [factsKey, serialize(value)]
  )
  return value
}

app.get("/api/insights", llmLimiter, async (req, res) => {
  try {
    const sessionsResult = await pool.query(`
SELECT start_time, end_time
FROM sessions
WHERE end_time IS NOT NULL
  AND EXTRACT(EPOCH FROM (end_time - start_time)) >= 60
  AND start_time >= NOW() - INTERVAL '28 days'
ORDER BY start_time
    `);
    const facts = await buildFactsWithGoal(sessionsResult.rows)
    const patterns = selectInsightPatterns(facts)

    // Fingerprint of exactly what would be sent to the LLM — same patterns,
    // same facts, same day rollover included (today's numbers shift the
    // facts even with no new sessions). If this matches last time's, the
    // model would only ever regenerate the same text (temperature: 0), so
    // skip the ~10s round trip entirely and serve the cached copy.
    const factsKey = JSON.stringify(
      patterns.map((p) => ({ key: p.key, stats: p.factsFor(facts) }))
    )

    // patterns (and therefore patternKeys) is derived fresh from facts on
    // every request regardless of the cache hit below — only the generated
    // insight text itself is what gets cached.
    const patternKeys = patterns.map((p) => p.key)

    const insights = await getCachedOrGenerate("insights_cache", "insights", factsKey, async () => {
      // Sequential, not Promise.all — Ollama processes one request at a
      // time by default, so calls would queue up regardless; sequential
      // keeps the logic (and any one failure) easy to reason about.
      const results = []
      for (const pattern of patterns) {
        try {
          results.push(await generateOneInsight(pattern, facts))
        } catch (err) {
          console.error(`[/api/insights] pattern "${pattern.key}" failed:`, err.message)
        }
      }
      if (results.length === 0) throw new Error("no insights generated")
      return results
    }, { serialize: JSON.stringify })

    res.json({ insights, patternKeys })
  } catch (err) {
    console.error("[/api/insights] failed:", err.message)
    res.status(503).json({ error: "insight unavailable" })
  }
});

// Pure JS, no LLM — the safety net for /api/insights/chart-description below.
// This is accessibility content (the only way a screen reader user gets
// anything from the chart), so it must never come back empty just because
// Ollama is slow or down.
const buildChartDescriptionFallback = (f) =>
  f.peakDay === null
    ? "No study time recorded in this period yet."
    : `Bar chart showing study time per day. Your busiest day was ${f.peakDay}, with a ${f.trendDirection} trend this week — averaging ${f.weekendAvgDuration} on weekends and ${f.weekdayAvgDuration} on weekdays.`

// Screen-reader-only description of the "Study time per day" chart, wired
// via aria-describedby on the frontend. Reuses the weeklyShape pattern's
// own facts/examples instead of a new prompt — same facts a sighted user
// already sees represented visually in the bar chart, just spoken. Scoped
// to the 7-day view only (see ChartDescription.jsx for the 30D/90D case).
app.get("/api/insights/chart-description", llmLimiter, async (req, res) => {
  try {
    const sessionsResult = await pool.query(`
SELECT start_time, end_time
FROM sessions
WHERE end_time IS NOT NULL
  AND EXTRACT(EPOCH FROM (end_time - start_time)) >= 60
  AND start_time >= NOW() - INTERVAL '28 days'
ORDER BY start_time
    `);
    const facts = buildInsightFacts(sessionsResult.rows)

    if (!weeklyShapePattern.applies(facts)) {
      return res.json({ description: buildChartDescriptionFallback(facts) })
    }

    const factsKey = JSON.stringify(weeklyShapePattern.factsFor(facts))

    let description
    try {
      description = await getCachedOrGenerate(
        "chart_description_cache", "description", factsKey,
        () => generateOneInsight(weeklyShapePattern, facts)
      )
    } catch (err) {
      // Not cached on purpose — a transient LLM failure shouldn't lock the
      // next request into the fallback once Ollama recovers.
      console.error("[/api/insights/chart-description] LLM failed, using fallback:", err.message)
      description = buildChartDescriptionFallback(facts)
    }

    res.json({ description })
  } catch (err) {
    console.error("[/api/insights/chart-description] failed:", err.message)
    res.json({ description: "Chart description unavailable." })
  }
});

// Curated by hand, not fetched from the web or generated by the model —
// after a session of watching a 1.5B model mangle simple numbers, handing
// it unstructured scraped text to summarize into a "tip" was a clear way to
// reintroduce the exact hallucination risk we just spent an afternoon
// removing. These are keyed to the same pattern names as INSIGHT_PATTERNS so
// the "which situation is the student in" logic isn't duplicated.
// Grounded in Dunlosky et al. (2013), "Improving Students' Learning With
// Effective Learning Techniques" (Psychological Science in the Public
// Interest, 14(1), 4-58) — the field's reference review, ranking 10 study
// techniques by evidence strength — plus learningscientists.org and
// retrievalpractice.org, which translate that same research into practical
// advice. Practice testing and distributed practice are rated highest;
// rereading/highlighting are rated low despite being the most commonly used,
// which is why several tips gently redirect toward the stronger techniques.
const DAILY_TIPS = {
  decliningTrend: [
    "Struggling to restart? Commit to just 10 minutes — momentum often takes over once you begin.",
    "A short session today beats a long one tomorrow that never happens. Aim small and consistent.",
    "Losing steam? Try low-effort retrieval practice: close your notes and jot down whatever you remember. It counts, and it rebuilds the habit.",
  ],
  productiveWindow: [
    "Block your most productive hours in your calendar and treat them as non-negotiable, like a meeting.",
    "Save your hardest material for your peak-focus window — easy review can wait for low-energy hours.",
    "In a long focus block, interleave two related topics instead of drilling one — mixing them improves how well you tell them apart later.",
  ],
  weekOverWeek: [
    "Momentum compounds — a good week often makes the next one easier. Keep the streak alive.",
    "Small, consistent improvements beat occasional big pushes. Keep stacking good weeks.",
    "This is what distributed practice looks like — spreading study across days works better than cramming it into one.",
  ],
  perfectWeek: [
    "Great consistency! Try self-explanation: as you go, pause and explain out loud why each step follows from the last.",
    "You're on a perfect streak — protect it, but don't be afraid to rest fully on your day off too.",
    "With a routine this solid, elaborative interrogation pays off: for each fact, ask yourself \"why is this true?\" and try to answer it.",
  ],
  consistencyProjection: [
    "You're close to a full week — even a 15-minute session on an off-day counts toward consistency.",
    "Consistency beats intensity. A short daily habit compounds faster than sporadic marathon sessions.",
    "Spreading sessions across more days (distributed practice) beats the same total time in fewer, longer ones — you're already set up for it.",
  ],
  goalConsistency: [
    "Implementation intentions — deciding exactly when and where you'll study next — make you far more likely to actually follow through than a vague goal alone.",
    "Break your goal into small milestones you can hit weekly. Progress toward a big goal is easiest to sustain when it's visible in small pieces.",
    "Write your goal somewhere you'll see it daily — externalizing a goal measurably improves follow-through compared to just holding it in mind.",
  ],
  goalTopic: [
    "Before switching topics, spend 2 minutes writing how what you just studied connects to your larger goal — it turns isolated facts into a plan.",
    "Keep a running list of topics you've covered toward your goal — seeing the list grow is its own motivation, and it's a ready-made review checklist later.",
    "When a topic feels disconnected from your goal, that's often a sign to zoom out — revisit why it matters before pushing further into the details.",
  ],
  weeklyShape: [
    "Notice which day you consistently do your best work — that's a strong candidate for scheduling your hardest material every week, not just this one.",
    "A weekday/weekend imbalance isn't a problem to fix by itself — it only matters if the lighter days are so light they break your streak.",
    "If your week trails off toward the end, try front-loading a slightly harder session early — momentum from a strong start tends to carry through.",
  ],
  forecastProjection: [
    "A projection based on your current pace is a floor, not a ceiling — small increases in frequency compound a lot over several weeks.",
    "Working backward from a deadline: split the remaining time into weekly checkpoints so a slow week is caught early, not the night before.",
    "If the projection looks tight, the highest-leverage change is usually consistency (studying most days) rather than longer individual sessions.",
  ],
  multiWeekTrend: [
    "A multi-week decline is easier to catch — and reverse — early than a single bad week is to judge in isolation. Zoom out regularly.",
    "If you're on a multi-week upswing, resist the urge to suddenly add much more — the trend itself, sustained, is the win worth protecting.",
    "Reviewing your last few weeks periodically (not just today) helps you tell a real pattern apart from normal day-to-day noise.",
  ],
  usualTime: [
    "Studying at the same time each day builds a habit loop — your brain starts to expect and prepare for it.",
    "Start today's session by testing yourself on yesterday's material before moving on — that quick retrieval pass is worth more than rereading it.",
  ],
  noDataYet: [
    "Getting started is the hardest part — a single 10-minute session today is enough to break the ice.",
    "Tip: the Pomodoro technique (25 min focus, 5 min break) is a great way to ease into a new study habit.",
    "From the start, test yourself instead of just rereading — practice testing is one of the two most well-supported study techniques in the research.",
  ],
  general: [
    "Practice testing beats rereading: close your notes and try to recall the material before you check it — the research consistently ranks this as the single most effective study technique.",
    "Distributed practice: the same total study time spread across several days beats one long cramming session, for almost any subject.",
    "Interleaving: mix related topics or problem types in one session instead of blocking them separately — it feels harder but improves your ability to tell them apart later.",
    "Elaborative interrogation: for any fact you're learning, ask yourself \"why is this true?\" and try to explain it — connecting new facts to reasons helps them stick.",
    "Self-explanation: narrate your own reasoning as you work through a problem, out loud or in writing — it surfaces gaps before an exam does.",
    "Highlighting and rereading feel productive but are rated among the weakest study techniques — swap time spent rereading for a quick self-test instead.",
    "The keyword mnemonic — linking a new term to a vivid image or familiar word that sounds like it — is a fast way to lock in vocabulary or names.",
    "For text-heavy material, try forming a mental image of what you're reading — imagery use is a small but real boost, especially for concrete content.",
    "A short summary in your own words after each section helps — but pair it with self-testing later, since summarizing alone is a weaker technique on its own.",
    "Take real breaks: stand up, look away from screens, and let your brain consolidate what you just learned.",
  ],
}

// FNV-1a hash so the same day + category always picks the same tip (stable
// all day, changes at midnight) without needing to store anything. A plain
// `hash*31 + charCode` mixes poorly for strings that differ by one
// incrementing digit (i.e. consecutive dates) — it produced a repeating
// 0,7,0,7,... pattern across real day-by-day testing. FNV-1a's per-byte
// XOR-then-multiply avoids that.
const pickStableIndex = (seed, length) => {
  let hash = 0x811c9dc5
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193)
  }
  return (hash >>> 0) % length
}

app.get("/api/tips/daily", llmLimiter, async (req, res) => {
  try {
    const sessionsResult = await pool.query(`
SELECT start_time, end_time
FROM sessions
WHERE end_time IS NOT NULL
  AND EXTRACT(EPOCH FROM (end_time - start_time)) >= 60
  AND start_time >= NOW() - INTERVAL '28 days'
ORDER BY start_time
    `);
    const facts = await buildFactsWithGoal(sessionsResult.rows)

    // Same "which situation is the student in" check INSIGHT_PATTERNS uses,
    // minus weeklySummary (a stats recap, not a study technique) — falls
    // through to the always-available general pool if nothing specific fits.
    const matched = INSIGHT_PATTERNS.find((p) => p.key !== "weeklySummary" && p.applies(facts))
    const category = matched ? matched.key : "general"
    const pool_ = DAILY_TIPS[category]?.length ? DAILY_TIPS[category] : DAILY_TIPS.general

    const today = appDayKey(new Date())
    const tip = pool_[pickStableIndex(`${today}:${category}`, pool_.length)]
    res.json({ tip, category })
  } catch (err) {
    console.error("[/api/tips/daily] failed:", err.message)
    res.status(503).json({ error: "tip unavailable" })
  }
});

// Catches everything the routes above don't handle themselves — mainly
// unexpected DB errors from the core CRUD routes, which have no try/catch
// of their own and rely on Express 5's automatic forwarding of rejected
// promises to error-handling middleware like this one. Logs the real
// error server-side (still visible in `docker logs`) but only ever sends
// a generic message to the client — Express's own default handler would
// otherwise leak the full stack trace (file paths, library internals) in
// the response body, which NODE_ENV=production alone doesn't prevent once
// a custom error handler like this is registered.
app.use((err, req, res, next) => {
  console.error(`[${req.method} ${req.path}] unhandled error:`, err.stack)
  if (res.headersSent) return next(err)
  res.status(500).json({ error: "something went wrong" })
})
