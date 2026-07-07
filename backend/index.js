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

const formatHoursMinutes = (rawMinutes) => {
  const totalMinutes = Math.round(rawMinutes)
  const h = Math.floor(totalMinutes / 60)
  const m = totalMinutes % 60
  return h === 0 ? `${m}m` : `${h}h ${m}m`
}

// Mirrors the frontend's computeStats (src/lib/format.js) closely enough for
// prompt purposes, minus the live-session ticking — an insight doesn't need
// to update mid-session, just on the last completed picture.
const summarizeWeek = (dailyStats) => {
  const minutesByDay = new Map(dailyStats.map(s => [s.day, Number(s.total_minutes)]))
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Athens' })
  const todayMinutes = minutesByDay.get(today) || 0

  let weeklyTotal = 0
  let activeDays = 0
  const cursor = new Date(`${today}T00:00:00Z`)
  for (let i = 0; i < 7; i++) {
    const key = cursor.toISOString().slice(0, 10)
    const minutes = minutesByDay.get(key) || 0
    if (minutes > 0) {
      weeklyTotal += minutes
      activeDays++
    }
    cursor.setUTCDate(cursor.getUTCDate() - 1)
  }

  let streak = 0
  const streakCursor = new Date(`${today}T00:00:00Z`)
  if (!minutesByDay.has(today)) streakCursor.setUTCDate(streakCursor.getUTCDate() - 1)
  while ((minutesByDay.get(streakCursor.toISOString().slice(0, 10)) || 0) > 0) {
    streak++
    streakCursor.setUTCDate(streakCursor.getUTCDate() - 1)
  }

  return { todayMinutes, weeklyTotal, activeDays, streak }
}

app.get("/api/insights", async (req, res) => {
  try {
    const dailyResult = await pool.query(`
SELECT
  TO_CHAR(DATE(start_time AT TIME ZONE 'Europe/Athens'), 'YYYY-MM-DD') AS day,
  ROUND(EXTRACT(EPOCH FROM SUM(end_time - start_time)) / 60, 1) AS total_minutes
FROM sessions
WHERE end_time IS NOT NULL
GROUP BY DATE(start_time AT TIME ZONE 'Europe/Athens')
ORDER BY day
    `);
    const { todayMinutes, weeklyTotal, activeDays, streak } = summarizeWeek(dailyResult.rows)

    const prompt = `You are a friendly, concise study-habit coach.
Write exactly one short, encouraging sentence (max 20 words) about this student's week. Describe the pattern in your own words — don't just repeat the numbers back.

Today: ${formatHoursMinutes(todayMinutes)} studied.
This week: ${formatHoursMinutes(weeklyTotal)} total across ${activeDays} active day${activeDays === 1 ? '' : 's'}.
Current streak: ${streak} day${streak === 1 ? '' : 's'}.

Insight:`

    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 60000)
    const ollamaRes = await fetch("http://ollama:11434/api/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model: "qwen2.5:0.5b", prompt, stream: false }),
      signal: controller.signal,
    })
    clearTimeout(timeout)

    if (!ollamaRes.ok) throw new Error(`ollama responded ${ollamaRes.status}`)
    const data = await ollamaRes.json()
    res.json({ insight: data.response.trim() })
  } catch (err) {
    console.error("[/api/insights] failed:", err.message)
    res.status(503).json({ error: "insight unavailable" })
  }
});
