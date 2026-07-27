import express from "express";
import dotenv from "dotenv";
import rateLimit, { ipKeyGenerator } from "express-rate-limit";
import pool from "./db.js";
import { generateOneInsight } from "./ollama.js";
import DAILY_TIPS from "./dailyTips.js";

dotenv.config({ quiet: true });

const app = express();
const port = 3000;

app.listen(port, '0.0.0.0', () => {
  console.log(`Listening on port ${port}`)
})

app.set('trust proxy', 'loopback')

const clientIp = (req) => ipKeyGenerator(req.headers['cf-connecting-ip'] || req.ip)

const generalLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 120,
  keyGenerator: clientIp,
  standardHeaders: true,
  legacyHeaders: false,
})

const llmLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 60,
  keyGenerator: clientIp,
  standardHeaders: true,
  legacyHeaders: false,
})

app.use('/api/', generalLimiter)
app.use(express.json());

const READ_ONLY = process.env.READ_ONLY === 'true'
const blockIfReadOnly = (req, res, next) => {
  if (READ_ONLY) return res.status(403).json({ error: "this is a read-only demo" })
  next()
}

const APP_TIMEZONE = process.env.TZ || "Europe/Athens"

const daysAgo = (n) => new Date(Date.now() - n * 24 * 60 * 60 * 1000).toISOString()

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
    await pool.query("UPDATE sessions SET end_time = $1 WHERE id = $2", [
      new Date().toISOString(),
      id,
    ]);
    res.json({ status: "stopped", id });
  } else {

    const result = await pool.query(
      "INSERT INTO sessions (start_time) VALUES ($1) RETURNING *",
      [new Date().toISOString()],
    );
    res.json({ status: "started", session: result.rows[0] });
  }
});

app.get("/api/sessions", async (req, res) => {
  const result = await pool.query(`
SELECT * FROM sessions
WHERE end_time IS NULL OR EXTRACT(EPOCH FROM (end_time - start_time)) >= 60
ORDER BY start_time DESC
  `);
  res.json(result.rows);
});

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
    [startDate.toISOString(), endDate.toISOString(), id]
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
const MAX_DAILY_MINUTES = 24 * 60;
const DATE_ONLY_RE = /^\d{4}-\d{2}-\d{2}$/;
// eslint-disable-next-line no-control-regex
const HAS_DISALLOWED_CONTROL_CHARS = /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/;
// eslint-disable-next-line no-control-regex
const HAS_ANY_CONTROL_CHARS = /[\x00-\x1F\x7F]/;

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

const VALID_CHART_RANGES = [7, 30, 90]

app.get("/api/stats/daily", async (req, res) => {
  const days = VALID_CHART_RANGES.includes(Number(req.query.days)) ? Number(req.query.days) : 7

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

const formatMinutesForProse = (minutes) => {
  const totalMinutes = Math.round(minutes)
  const h = Math.floor(totalMinutes / 60)
  const m = totalMinutes % 60
  if (h === 0) return `${m}m`
  return `${h}h ${m}m`
}

const buildInsightFacts = (sessions) => {
  const today = appDayKey(new Date())
  const todayDate = new Date(`${today}T00:00:00Z`)
  const daysAgo = (n) => {
    const d = new Date(todayDate)
    d.setUTCDate(d.getUTCDate() - n)
    return d
  }
  const currentWeekStart = daysAgo(6)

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

  const twoDaysAgoMinutes = dailyTotals.get(appDayKey(daysAgo(2))) || 0
  const yesterdayMinutes = dailyTotals.get(appDayKey(daysAgo(1))) || 0
  const todayMinutes = dailyTotals.get(today) || 0
  const decliningTrend = twoDaysAgoMinutes > 0 && twoDaysAgoMinutes > yesterdayMinutes && yesterdayMinutes > todayMinutes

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

  const DOW_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]
  const weekDayEntries = []
  for (let n = 0; n < windowDays; n++) {
    const d = daysAgo(n)
    weekDayEntries.push({ total: dailyTotals.get(appDayKey(d)) || 0, dow: d.getUTCDay() })
  }
  const peakEntry = weekDayEntries.reduce((best, e) => (e.total > best.total ? e : best), weekDayEntries[0])
  const peakDay = peakEntry.total > 0 ? DOW_NAMES[peakEntry.dow] : null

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

  const weeksOfHistory = weekBuckets.filter((b) => b.days.size > 0).length
  const weekConsistencyPct = weekBuckets.map((b) => Math.round((b.days.size / 7) * 100))
  const olderWeeksAvg = (weekConsistencyPct[2] + weekConsistencyPct[3]) / 2
  const newerWeeksAvg = (weekConsistencyPct[0] + weekConsistencyPct[1]) / 2
  const weekTrendDelta = newerWeeksAvg - olderWeeksAvg
  const multiWeekTrendDirection =
    weekTrendDelta >= 15 ? "rising" : weekTrendDelta <= -15 ? "declining" : "steady"
  const earlierWeeksConsistencyPct = Math.round(olderWeeksAvg)
  const recentWeeksConsistencyPct = Math.round(newerWeeksAvg)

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

const buildFactsWithGoal = async (sessions) => {
  const settingsResult = await pool.query(
    "SELECT goal_text, current_topic, target_date::text FROM settings WHERE id = 1"
  )
  const facts = buildInsightFacts(sessions)
  const targetDate = settingsResult.rows[0]?.target_date ?? null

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

const INSIGHT_PATTERNS = [
  {
    key: "decliningTrend",
    category: "trend",
    applies: (f) => f.decliningTrend,
    factsFor: (f) => ({
      twoDaysAgo: f.twoDaysAgoDuration, yesterday: f.yesterdayDuration,
      today: f.todayDuration, totalDrop: f.totalDropDuration, suggestedMinutes: f.suggestedMinutes,
    }),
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
    applies: (f) => f.sessionCount > 0,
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
    if (selected.length === before) break
  }
  return selected
}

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
  AND start_time >= $1
ORDER BY start_time
    `, [daysAgo(28)]);
    const facts = await buildFactsWithGoal(sessionsResult.rows)
    const patterns = selectInsightPatterns(facts)

    const factsKey = JSON.stringify(
      patterns.map((p) => ({ key: p.key, stats: p.factsFor(facts) }))
    )

    const patternKeys = patterns.map((p) => p.key)

    const insights = await getCachedOrGenerate("insights_cache", "insights", factsKey, async () => {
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

const buildChartDescriptionFallback = (f) =>
  f.peakDay === null
    ? "No study time recorded in this period yet."
    : `Bar chart showing study time per day. Your busiest day was ${f.peakDay}, with a ${f.trendDirection} trend this week — averaging ${f.weekendAvgDuration} on weekends and ${f.weekdayAvgDuration} on weekdays.`

app.get("/api/insights/chart-description", llmLimiter, async (req, res) => {
  try {
    const sessionsResult = await pool.query(`
SELECT start_time, end_time
FROM sessions
WHERE end_time IS NOT NULL
  AND EXTRACT(EPOCH FROM (end_time - start_time)) >= 60
  AND start_time >= $1
ORDER BY start_time
    `, [daysAgo(28)]);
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
      console.error("[/api/insights/chart-description] LLM failed, using fallback:", err.message)
      description = buildChartDescriptionFallback(facts)
    }

    res.json({ description })
  } catch (err) {
    console.error("[/api/insights/chart-description] failed:", err.message)
    res.json({ description: "Chart description unavailable." })
  }
});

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
  AND start_time >= $1
ORDER BY start_time
    `, [daysAgo(28)]);
    const facts = await buildFactsWithGoal(sessionsResult.rows)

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

app.use((err, req, res, next) => {
  console.error(`[${req.method} ${req.path}] unhandled error:`, err.stack)
  if (res.headersSent) return next(err)
  res.status(500).json({ error: "something went wrong" })
})
