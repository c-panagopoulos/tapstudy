import { useEffect, useState } from "react"

// Screen-reader-only text for the "Study time per day" chart, linked via
// aria-describedby on SimpleBarChart's own root element (see Dashboard.jsx).
// Only the 7-day view gets the rich, pattern-based description (backed by
// the weeklyShape insight facts) — 30D/90D use a simple, always-accurate
// client-side sentence instead, rather than describing a "shape" we haven't
// actually computed for those ranges.
const ChartDescription = ({ refreshToken, chartRangeDays }) => {
  const [fetchedDescription, setFetchedDescription] = useState(null)

  useEffect(() => {
    if (chartRangeDays !== 7) return // 30D/90D text is derived directly below, nothing to fetch

    let cancelled = false
    fetch('/api/insights/chart-description')
      .then((res) => {
        if (!res.ok) throw new Error('chart description request failed')
        return res.json()
      })
      .then((data) => {
        if (!cancelled) setFetchedDescription(data.description)
      })
      // Fail quietly, same as AIInsight — the backend's own fallback already
      // covers an LLM failure; a fetch failure here means something more
      // fundamental broke, and staying silent beats a stale/broken string.
      .catch(() => {
        if (!cancelled) setFetchedDescription(null)
      })
    return () => { cancelled = true }
  }, [refreshToken, chartRangeDays])

  const description = chartRangeDays === 7
    ? fetchedDescription
    : `Bar chart showing total study time per day for the last ${chartRangeDays} days.`

  if (!description) return null

  return (
    <p id="study-chart-desc" className="sr-only">
      {description}
    </p>
  )
}

export default ChartDescription
