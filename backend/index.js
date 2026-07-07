import express from "express";
import dotenv from "dotenv";
import cors from "cors";
import pool from "./db.js";

dotenv.config({ quiet: true });

const app = express();
const port = 3000;

app.listen(port, '0.0.0.0', () => {
  console.log(`Listening on port ${port}`)
})

app.use(cors());

app.post("/api/scan", async (req, res) => {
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
  const result = await pool.query(
    "SELECT * FROM sessions ORDER BY start_time DESC",
  );
  res.json(result.rows);
});

app.get("/api/settings", (req, res) => {
  res.json({
    dailyGoalMinutes: Number(process.env.DAILY_GOAL_MINUTES) || 0,
    dailyMinimumMinutes: Number(process.env.DAILY_MINIMUM_MINUTES) || 0,
  });
});

app.get("/api/stats/daily", async (req, res) => {
  const result = await pool.query(`
SELECT
  TO_CHAR(DATE(start_time AT TIME ZONE 'Europe/Athens'), 'YYYY-MM-DD') AS day,
  ROUND(EXTRACT(EPOCH FROM SUM(end_time - start_time)) / 60, 1) AS total_minutes
FROM sessions
WHERE end_time IS NOT NULL
GROUP BY DATE(start_time AT TIME ZONE 'Europe/Athens')
ORDER BY day
  `);
  res.json(result.rows);
});

const athensDayKey = (date) => date.toLocaleDateString('en-CA', { timeZone: 'Europe/Athens' })

// Hour-of-day as a decimal (e.g. 18:30 -> 18.5), so "average start time"
// across several sessions is a plain arithmetic mean.
const athensHourDecimal = (date) => {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Athens', hour: '2-digit', minute: '2-digit', hour12: false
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

// Pulls raw sessions (not the daily-aggregated view /api/stats/daily uses)
// so we can look at time-of-day and session length, and compares this
// 7-day window against the previous one for a week-over-week read.
const buildInsightFacts = (sessions) => {
  const today = athensDayKey(new Date())
  const todayDate = new Date(`${today}T00:00:00Z`)
  const daysAgo = (n) => {
    const d = new Date(todayDate)
    d.setUTCDate(d.getUTCDate() - n)
    return d
  }
  const currentWeekStart = daysAgo(6)   // today + 6 days back = a 7-day window
  const previousWeekStart = daysAgo(13)
  const previousWeekEnd = daysAgo(7)

  const currentWeek = { days: new Set(), durations: [], startHours: [] }
  const previousWeek = { days: new Set() }
  const dailyTotals = new Map()

  for (const s of sessions) {
    const start = new Date(s.start_time)
    const dayKey = athensDayKey(start)
    const dayDate = new Date(`${dayKey}T00:00:00Z`)
    const durationMin = (new Date(s.end_time) - start) / 60000

    if (dayDate >= currentWeekStart) {
      currentWeek.days.add(dayKey)
      currentWeek.durations.push(durationMin)
      currentWeek.startHours.push(athensHourDecimal(start))
      dailyTotals.set(dayKey, (dailyTotals.get(dayKey) || 0) + durationMin)
    } else if (dayDate >= previousWeekStart && dayDate < previousWeekEnd) {
      previousWeek.days.add(dayKey)
    }
  }

  const activeDays = currentWeek.days.size
  const prevActiveDays = previousWeek.days.size
  const avg = (arr) => arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : null
  const avgStartHour = avg(currentWeek.startHours)
  const avgSessionMinutes = avg(currentWeek.durations)

  // Last 3 days, most-recent-last, to spot a declining trend. "Today" may
  // legitimately be low just because the day isn't over — that's fine, the
  // nudge ("even 20 minutes keeps it going") still makes sense either way.
  const twoDaysAgoMinutes = dailyTotals.get(athensDayKey(daysAgo(2))) || 0
  const yesterdayMinutes = dailyTotals.get(athensDayKey(daysAgo(1))) || 0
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

  // Plain JSON handed straight to the model — see the few-shot prompt below.
  // Every derived number (percentages, deltas, the "one more day" projection)
  // is pre-computed here, never left for the model to add/subtract itself —
  // small models are unreliable at arithmetic, so it should only ever need
  // to copy a number, never compute one.
  const consistencyPct = Math.round((activeDays / 7) * 100)
  const prevConsistencyPct = Math.round((prevActiveDays / 7) * 100)
  return {
    activeDays,
    consistencyPct,
    nextConsistencyPct: Math.round(((activeDays + 1) / 7) * 100),
    prevConsistencyPct,
    consistencyDeltaPct: Math.abs(consistencyPct - prevConsistencyPct),
    sessionCount: currentWeek.durations.length,
    weeklyTotalMinutes: Math.round(currentWeek.durations.reduce((a, b) => a + b, 0)),
    avgSessionMinutes: avgSessionMinutes === null ? null : Math.round(avgSessionMinutes),
    avgStartTime: avgStartHour === null ? null : formatHourDecimal(avgStartHour),
    decliningTrend,
    twoDaysAgoMinutes: Math.round(twoDaysAgoMinutes),
    yesterdayMinutes: Math.round(yesterdayMinutes),
    todayMinutes: Math.round(todayMinutes),
    suggestedMinutes: 20,
    longSessionCount: longHours.length,
    productiveWindowStart,
    productiveWindowEnd,
  }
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
    applies: (f) => f.decliningTrend,
    factsFor: (f) => ({
      twoDaysAgoMinutes: f.twoDaysAgoMinutes, yesterdayMinutes: f.yesterdayMinutes,
      todayMinutes: f.todayMinutes, suggestedMinutes: f.suggestedMinutes,
    }),
    example: {
      stats: { twoDaysAgoMinutes: 90, yesterdayMinutes: 45, todayMinutes: 0, suggestedMinutes: 20 },
      insight: "Your study time has dropped for 3 days straight (90 → 45 → 0 minutes) — even a quick 20-minute session today keeps your momentum alive.",
    },
  },
  {
    key: "productiveWindow",
    applies: (f) => f.productiveWindowStart !== null,
    factsFor: (f) => ({
      productiveWindowStart: f.productiveWindowStart, productiveWindowEnd: f.productiveWindowEnd,
      longSessionCount: f.longSessionCount,
    }),
    example: {
      stats: { productiveWindowStart: "11:30", productiveWindowEnd: "14:30", longSessionCount: 5 },
      insight: "Your longest, most focused sessions consistently happen between 11:30 and 14:30 — a great window for your hardest tasks.",
    },
  },
  {
    key: "weekOverWeek",
    applies: (f) => f.prevConsistencyPct > 0 && f.consistencyDeltaPct >= 15,
    factsFor: (f) => ({
      consistencyPct: f.consistencyPct, prevConsistencyPct: f.prevConsistencyPct,
      consistencyDeltaPct: f.consistencyDeltaPct,
    }),
    example: {
      stats: { consistencyPct: 71, prevConsistencyPct: 43, consistencyDeltaPct: 28 },
      insight: "You're studying 28 percentage points more consistently this week (71%) than last week (43%) — great momentum!",
    },
  },
  {
    key: "perfectWeek",
    applies: (f) => f.activeDays === 7,
    factsFor: (f) => ({ avgSessionMinutes: f.avgSessionMinutes, avgStartTime: f.avgStartTime }),
    example: {
      stats: { avgSessionMinutes: 58, avgStartTime: "18:45" },
      insight: "A perfect 7-day study streak, usually kicking off around 18:45 for about 58 minutes at a time — excellent consistency!",
    },
  },
  {
    key: "consistencyProjection",
    applies: (f) => f.activeDays >= 3 && f.activeDays <= 6,
    factsFor: (f) => ({
      activeDays: f.activeDays, consistencyPct: f.consistencyPct, nextConsistencyPct: f.nextConsistencyPct,
    }),
    example: {
      stats: { activeDays: 4, consistencyPct: 57, nextConsistencyPct: 71 },
      insight: "You've studied on 4 of the last 7 days (57% consistency) — one more study day would raise that to 71%!",
    },
  },
  {
    key: "usualTime",
    applies: (f) => f.sessionCount >= 3 && f.avgStartTime !== null,
    factsFor: (f) => ({ avgStartTime: f.avgStartTime, avgSessionMinutes: f.avgSessionMinutes }),
    example: {
      stats: { avgStartTime: "18:30", avgSessionMinutes: 52 },
      insight: "You usually settle in around 18:30 for sessions averaging 52 minutes — a solid, predictable rhythm.",
    },
  },
  {
    key: "noDataYet",
    applies: (f) => f.sessionCount === 0,
    factsFor: () => ({}),
    example: {
      stats: {},
      insight: "No study sessions logged yet this week — tap your NFC tag or press \"+ New session\" to start your first one.",
    },
  },
  {
    key: "weeklySummary",
    applies: (f) => f.sessionCount > 0, // guaranteed filler, but noDataYet covers the zero case better
    factsFor: (f) => ({ activeDays: f.activeDays, weeklyTotalMinutes: f.weeklyTotalMinutes }),
    example: {
      stats: { activeDays: 3, weeklyTotalMinutes: 120 },
      insight: "You've put in 120 minutes across 3 study days this week — steady progress.",
    },
  },
]

const generateOneInsight = async (pattern, facts) => {
  const stats = pattern.factsFor(facts)
  const prompt = `You are a friendly, concise study-habit coach. Given the JSON stats below, write ONE short, encouraging sentence (max 25 words). Copy numbers exactly — never invent, drop, or change them.

Example
Stats: ${JSON.stringify(pattern.example.stats)}
Insight: ${pattern.example.insight}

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
        model: "qwen2.5:1.5b",
        messages: [{ role: "user", content: prompt }],
        temperature: 0,
      }),
      signal: controller.signal,
    })
    if (!ollamaRes.ok) throw new Error(`ollama responded ${ollamaRes.status}`)
    const data = await ollamaRes.json()
    return data.choices[0].message.content.trim()
  } finally {
    clearTimeout(timeout)
  }
}

app.get("/api/insights", async (req, res) => {
  try {
    const sessionsResult = await pool.query(`
SELECT start_time, end_time
FROM sessions
WHERE end_time IS NOT NULL
  AND start_time >= NOW() - INTERVAL '14 days'
ORDER BY start_time
    `);
    const facts = buildInsightFacts(sessionsResult.rows)
    const patterns = INSIGHT_PATTERNS.filter((p) => p.applies(facts)).slice(0, 5)

    // Sequential, not Promise.all — Ollama processes one request at a time
    // by default, so calls would queue up regardless; sequential keeps the
    // logic (and any one failure) easy to reason about.
    const insights = []
    for (const pattern of patterns) {
      try {
        insights.push(await generateOneInsight(pattern, facts))
      } catch (err) {
        console.error(`[/api/insights] pattern "${pattern.key}" failed:`, err.message)
      }
    }

    if (insights.length === 0) throw new Error("no insights generated")
    res.json({ insights })
  } catch (err) {
    console.error("[/api/insights] failed:", err.message)
    res.status(503).json({ error: "insight unavailable" })
  }
});

// Curated by hand, not fetched from the web or generated by the model —
// after a session of watching a 1.5B model mangle simple numbers, handing
// it unstructured scraped text to summarize into a "tip" was a clear way to
// reintroduce the exact hallucination risk we just spent an afternoon
// removing. These are keyed to the same pattern names as INSIGHT_PATTERNS so
// the "which situation is the student in" logic isn't duplicated.
const DAILY_TIPS = {
  decliningTrend: [
    "Struggling to restart? Commit to just 10 minutes — momentum often takes over once you begin.",
    "A short session today beats a long one tomorrow that never happens. Aim small and consistent.",
  ],
  productiveWindow: [
    "Block your most productive hours in your calendar and treat them as non-negotiable, like a meeting.",
    "Save your hardest material for your peak-focus window — easy review can wait for low-energy hours.",
  ],
  weekOverWeek: [
    "Momentum compounds — a good week often makes the next one easier. Keep the streak alive.",
    "Small, consistent improvements beat occasional big pushes. Keep stacking good weeks.",
  ],
  perfectWeek: [
    "Great consistency! Try mixing in active recall or spaced repetition to make sessions even more effective.",
    "You're on a perfect streak — protect it, but don't be afraid to rest fully on your day off too.",
  ],
  consistencyProjection: [
    "You're close to a full week — even a 15-minute session on an off-day counts toward consistency.",
    "Consistency beats intensity. A short daily habit compounds faster than sporadic marathon sessions.",
  ],
  usualTime: [
    "Studying at the same time each day builds a habit loop — your brain starts to expect and prepare for it.",
  ],
  noDataYet: [
    "Getting started is the hardest part — a single 10-minute session today is enough to break the ice.",
    "Tip: the Pomodoro technique (25 min focus, 5 min break) is a great way to ease into a new study habit.",
  ],
  general: [
    "Active recall (testing yourself) beats passive rereading — try closing your notes and recalling the key points.",
    "Spaced repetition — reviewing material a few days after first learning it — locks it into long-term memory far better than cramming.",
    "Explain what you just studied out loud, as if teaching someone else. Gaps in your explanation reveal gaps in understanding.",
    "Take real breaks: stand up, look away from screens, and let your brain consolidate what you just learned.",
    "Interleave topics instead of studying one subject for hours straight — mixing related topics improves long-term retention.",
  ],
}

// Simple string hash so the same day + category always picks the same tip
// (stable all day, changes at midnight) without needing to store anything.
const pickStableIndex = (seed, length) => {
  let hash = 0
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0
  }
  return hash % length
}

app.get("/api/tips/daily", async (req, res) => {
  try {
    const sessionsResult = await pool.query(`
SELECT start_time, end_time
FROM sessions
WHERE end_time IS NOT NULL
  AND start_time >= NOW() - INTERVAL '14 days'
ORDER BY start_time
    `);
    const facts = buildInsightFacts(sessionsResult.rows)

    // Same "which situation is the student in" check INSIGHT_PATTERNS uses,
    // minus weeklySummary (a stats recap, not a study technique) — falls
    // through to the always-available general pool if nothing specific fits.
    const matched = INSIGHT_PATTERNS.find((p) => p.key !== "weeklySummary" && p.applies(facts))
    const category = matched ? matched.key : "general"
    const pool_ = DAILY_TIPS[category]?.length ? DAILY_TIPS[category] : DAILY_TIPS.general

    const today = athensDayKey(new Date())
    const tip = pool_[pickStableIndex(`${today}:${category}`, pool_.length)]
    res.json({ tip, category })
  } catch (err) {
    console.error("[/api/tips/daily] failed:", err.message)
    res.status(503).json({ error: "tip unavailable" })
  }
});
