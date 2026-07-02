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
