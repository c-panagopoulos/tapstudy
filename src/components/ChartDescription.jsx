import { useEffect, useState } from "react"

const ChartDescription = ({ refreshToken, chartRangeDays }) => {
  const [fetchedDescription, setFetchedDescription] = useState(null)

  useEffect(() => {
    if (chartRangeDays !== 7) return

    let cancelled = false
    fetch('/api/insights/chart-description')
      .then((res) => {
        if (!res.ok) throw new Error('chart description request failed')
        return res.json()
      })
      .then((data) => {
        if (!cancelled) setFetchedDescription(data.description)
      })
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
