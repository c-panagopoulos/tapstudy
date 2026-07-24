import { useEffect, useState } from "react"
import { motion } from "motion/react"
import { Orbit } from "ldrs/react"
import "ldrs/react/Orbit.css"
import { IconSparkle } from "./icons"
import { fadeUp } from "../lib/animations"
import FadeDivider from "./FadeDivider"

const BROADER_SCOPE_PATTERN_KEYS = ["multiWeekTrend", "forecastProjection"]

const AIInsight = ({ refreshToken }) => {
  const [insights, setInsights] = useState([])
  const [patternKeys, setPatternKeys] = useState([])
  const [status, setStatus] = useState("loading")

  useEffect(() => {
    let cancelled = false
    const fetchInsights = async () => {
      setStatus((prev) => (prev === "ready" ? prev : "loading"))
      try {
        const res = await fetch('/api/insights')
        if (res.status === 429) {
          if (!cancelled) setStatus("rate-limited")
          return
        }
        if (!res.ok) throw new Error('insights request failed')
        const data = await res.json()
        if (!cancelled) {
          setInsights(data.insights)
          setPatternKeys(data.patternKeys || [])
          setStatus("ready")
        }
      } catch {
        if (!cancelled) setStatus("error")
      }
    }
    fetchInsights()
    return () => { cancelled = true }
  }, [refreshToken])

  const hasBroaderScope = patternKeys.some((key) => BROADER_SCOPE_PATTERN_KEYS.includes(key))

  return (
    <motion.div
      variants={fadeUp}
      whileHover={{ y: -4 }}
      className="h-full bg-ts-surface border border-ts-border rounded-2xl px-5 py-4 flex flex-col"
    >
      <h2 className="shrink-0 text-base font-semibold text-ts-text-primary">
        <span className="text-ts-accent">AI</span> Insights
      </h2>
      {status === "ready" && !hasBroaderScope ? (
        <p className="shrink-0 text-xs text-ts-text-faint mb-1">Last 7 days</p>
      ) : null}
      <div className="flex-1 min-h-0 flex flex-col">
        {status === "loading" ? (
          <div className="flex-1 flex items-center justify-center gap-3">
            <p className="text-sm text-ts-text-secondary flex items-center gap-1.5">
              Thinking about your week
              <Orbit size="16" speed="1.5" color="var(--color-ts-accent)" />
            </p>
          </div>
        ) : status === "rate-limited" ? (
          <div className="flex-1 flex items-center gap-3">
            <IconSparkle className="text-ts-accent shrink-0" size={16} />
            <p className="text-sm text-ts-text-secondary">
              Too many requests to the AI just now - try again in a minute.
            </p>
          </div>
        ) : status === "error" ? (
          <div className="flex-1 flex items-center gap-3">
            <IconSparkle className="text-ts-accent shrink-0" size={16} />
            <p className="text-sm text-ts-text-secondary">
              Couldn't load insights - try refreshing the page.
            </p>
          </div>
        ) : (
          <div className="flex-1 min-h-0 flex flex-col overflow-y-auto scrollbar-surface">
            {insights.map((text, i) => (
              <div key={i}>
                {i > 0 ? <FadeDivider strong /> : null}
                <div className="flex items-center gap-3 py-3">
                  <IconSparkle className="text-ts-accent shrink-0" size={16} />
                  <p className="text-sm text-ts-text-secondary">{text}</p>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </motion.div>
  )
}

export default AIInsight
