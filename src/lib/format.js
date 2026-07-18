const dayKey = (dateStr) => dateStr.slice(0, 10)

// timezone comes from the backend's /api/settings response (APP_TIMEZONE,
// itself the TZ env var) — computing "today" in the browser's own local
// zone instead would disagree with how the backend bucketed dailyStats,
// wrongly shifting today's total to yesterday's (or vice versa) whenever
// the viewer's timezone differs from the deployment's configured one.
const todayKey = (timezone) =>
  new Date().toLocaleDateString('en-CA', { timeZone: timezone })

export const formatHoursMinutes = (rawMinutes) => {
  const totalMinutes = Math.round(rawMinutes)
  const h = Math.floor(totalMinutes / 60)
  const m = totalMinutes % 60
  if (h === 0) return `${m}m`
  return `${h}h ${m}m`
}

export const formatSessionTime = (start, timezone) => {
  const date = new Date(start)
  // Compare app-timezone day keys, not toDateString() (browser-local) — a
  // session just before midnight in the app's timezone shouldn't read as
  // "today" to a viewer whose browser happens to be a day ahead/behind.
  const isToday = todayKey(timezone) === date.toLocaleDateString('en-CA', { timeZone: timezone })
  const time = date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: timezone })
  const day = isToday ? 'today' : date.toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', timeZone: timezone })
  return `${time} · ${day}`
}

export const formatDuration = (start, end) => {
  if (!end) return null
  const totalSeconds = Math.max(0, Math.round((new Date(end) - new Date(start)) / 1000))
  const h = Math.floor(totalSeconds / 3600)
  const m = Math.floor((totalSeconds % 3600) / 60)
  const s = totalSeconds % 60
  return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

export const computeStats = (dailyStats, liveMinutesToday = 0, timezone = 'UTC') => {
  const minutesByDay = new Map(dailyStats.map(s => [dayKey(s.day), Number(s.total_minutes)]))
  const today = todayKey(timezone)

  if (liveMinutesToday > 0) {
    minutesByDay.set(today, (minutesByDay.get(today) || 0) + liveMinutesToday)
  }

  const todayMinutes = minutesByDay.get(today) || 0

  // Loops over however many days the chart-range toggle asked for (7/30/90)
  // instead of a hardcoded week, so "period total" always matches whatever
  // window is currently on screen.
  let periodTotal = 0
  let activeDays = 0
  const cursor = new Date(`${today}T00:00:00Z`)
  for (let i = 0; i < dailyStats.length; i++) {
    const key = cursor.toISOString().slice(0, 10)
    const minutes = minutesByDay.get(key) || 0
    if (minutes > 0) {
      periodTotal += minutes
      activeDays++
    }
    cursor.setUTCDate(cursor.getUTCDate() - 1)
  }
  const average = activeDays > 0 ? periodTotal / activeDays : 0

  let streak = 0
  const streakCursor = new Date(`${today}T00:00:00Z`)
  if ((minutesByDay.get(today) || 0) === 0) streakCursor.setUTCDate(streakCursor.getUTCDate() - 1)
  while (true) {
    const key = streakCursor.toISOString().slice(0, 10)
    if ((minutesByDay.get(key) || 0) > 0) {
      streak++
      streakCursor.setUTCDate(streakCursor.getUTCDate() - 1)
    } else break
  }

  return { todayMinutes, periodTotal, activeDays, average, streak }
}
