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

  for (const s of sessions) {
    const start = new Date(s.start_time)
    const dayKey = athensDayKey(start)
    const dayDate = new Date(`${dayKey}T00:00:00Z`)

    if (dayDate >= currentWeekStart) {
      currentWeek.days.add(dayKey)
      currentWeek.durations.push((new Date(s.end_time) - start) / 60000)
      currentWeek.startHours.push(athensHourDecimal(start))
    } else if (dayDate >= previousWeekStart && dayDate < previousWeekEnd) {
      previousWeek.days.add(dayKey)
    }
  }

  const activeDays = currentWeek.days.size
  const prevActiveDays = previousWeek.days.size
  const avg = (arr) => arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : null
  const avgStartHour = avg(currentWeek.startHours)
  const avgSessionMinutes = avg(currentWeek.durations)

  // Plain JSON handed straight to the model — see the few-shot prompt below.
  // nextConsistencyPct and consistencyDeltaPct are pre-computed here, not
  // left for the model to add/subtract itself — small models are unreliable
  // at arithmetic, so it should only ever need to copy a number, never
  // compute one.
  const consistencyPct = Math.round((activeDays / 7) * 100)
  const prevConsistencyPct = Math.round((prevActiveDays / 7) * 100)
  return {
    activeDays,
    consistencyPct,
    nextConsistencyPct: Math.round(((activeDays + 1) / 7) * 100),
    prevConsistencyPct,
    consistencyDeltaPct: Math.abs(consistencyPct - prevConsistencyPct),
    sessionCount: currentWeek.durations.length,
    avgSessionMinutes: avgSessionMinutes === null ? null : Math.round(avgSessionMinutes),
    avgStartTime: avgStartHour === null ? null : formatHourDecimal(avgStartHour),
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

    const prompt = `You are a friendly, concise study-habit coach. Given the JSON stats for a student's week, write ONE short, encouraging sentence (max 25 words) highlighting the single most interesting pattern. Copy numbers from the JSON exactly — never invent, drop, or change them.

Example 1
Stats: {"activeDays":4,"consistencyPct":57,"nextConsistencyPct":71,"prevConsistencyPct":0,"consistencyDeltaPct":57,"sessionCount":4,"avgSessionMinutes":49,"avgStartTime":null}
Insight: You've studied on 4 of the last 7 days (57% consistency) — just one more day this week would push that to 71%!

Example 2
Stats: {"activeDays":5,"consistencyPct":71,"nextConsistencyPct":86,"prevConsistencyPct":43,"consistencyDeltaPct":28,"sessionCount":6,"avgSessionMinutes":52,"avgStartTime":"18:30"}
Insight: You're studying 28 percentage points more consistently this week (71%) than last week (43%) — great momentum!

Example 3
Stats: {"activeDays":7,"consistencyPct":100,"nextConsistencyPct":100,"prevConsistencyPct":86,"consistencyDeltaPct":14,"sessionCount":9,"avgSessionMinutes":58,"avgStartTime":"18:45"}
Insight: A perfect 7-day study streak, usually kicking off around 18:45 for about 58 minutes at a time — excellent consistency!

Now write the insight for this student.
Stats: ${JSON.stringify(facts)}
Insight:`

    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 60000)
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
    clearTimeout(timeout)

    if (!ollamaRes.ok) throw new Error(`ollama responded ${ollamaRes.status}`)
    const data = await ollamaRes.json()
    res.json({ insight: data.choices[0].message.content.trim() })
  } catch (err) {
    console.error("[/api/insights] failed:", err.message)
    res.status(503).json({ error: "insight unavailable" })
  }
});
