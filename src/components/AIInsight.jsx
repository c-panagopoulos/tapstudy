import { useEffect, useState } from "react"
import { motion } from "motion/react"
import { IconSparkle } from "./icons"
import { fadeUp } from "../lib/animations"
import FadeDivider from "./FadeDivider"

// These patterns describe more than "the last 7 days" (a month-long trend,
// a future deadline) — showing the "Last 7 days" subtitle alongside one of
// them would contradict the insight's own text, so it's hidden instead of
// asserting a timeframe that isn't true for everything on the card.
const BROADER_SCOPE_PATTERN_KEYS = ["multiWeekTrend", "forecastProjection"]

// Fetched on mount and again whenever `refreshToken` changes (Dashboard
// bumps it when a session finishes) — otherwise not polled, since this hits
// a local LLM and we don't want to fire a generation on every 5s stats
// refresh like the rest of the dashboard does.
const AIInsight = ({ refreshToken }) => {
  const [insights, setInsights] = useState([])
  const [patternKeys, setPatternKeys] = useState([])
  const [status, setStatus] = useState("loading")

  useEffect(() => {
    let cancelled = false
    const fetchInsights = async () => {
      // Only show the "thinking" skeleton before the very first successful
      // load. A refetch (after a session stops) almost always hits the
      // backend's cache and resolves in milliseconds — flashing to the
      // loading skeleton and back for that brief a window read as a
      // jarring flicker instead. Keep the previous insights on screen
      // until the new ones (or an error/rate-limit state) are ready.
      setStatus((prev) => (prev === "ready" ? prev : "loading"))
      try {
        const res = await fetch('/api/insights')
        // A 429 here is us throttling our own frontend (three components
        // share one LLM rate limit budget, see backend/index.js), not
        // Ollama being unavailable — worth telling the user, unlike a
        // genuine failure which fails quietly below.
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

  // Fail quietly — this is a nice-to-have, not core functionality. If Ollama
  // isn't running (e.g. local dev without the container), the dashboard
  // should look exactly like it did before this feature existed. A
  // rate-limited response is different: it's actionable (wait and retry),
  // so it gets its own visible state below instead of vanishing.
  if (status === "error") return null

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
      <div className="flex-1 flex flex-col">
        {status === "loading" ? (
          <div className="flex-1 flex items-center gap-3">
            {/* Only this loading state's sparkle spins — a static icon next
                to "Thinking…" gave no sense that anything was actually
                happening during what can be an 8-30s wait on first load.
                A plain CSS/Framer Motion spin instead of pulling in a
                loader library (see the Live-indicator ripple earlier) —
                same reasoning, no new dependency for something this small. */}
            <motion.div
              animate={{ rotate: 360 }}
              transition={{ repeat: Infinity, duration: 1.6, ease: "linear" }}
            >
              <IconSparkle className="text-ts-accent shrink-0" size={16} />
            </motion.div>
            <p className="text-sm text-ts-text-secondary">Thinking about your week…</p>
          </div>
        ) : status === "rate-limited" ? (
          <div className="flex-1 flex items-center gap-3">
            <IconSparkle className="text-ts-accent shrink-0" size={16} />
            <p className="text-sm text-ts-text-secondary">
              Too many requests to the AI just now — try again in a minute.
            </p>
          </div>
        ) : (
          <div className="flex-1 flex flex-col xl:justify-center">
            {insights.map((text, i) => (
              <div key={i}>
                {i > 0 ? <FadeDivider strong /> : null}
                {/* py- (not pb-) so each row gets breathing room on both
                    sides of the divider, not just below it — with only
                    pb-3 before, rows sat flush against the divider above
                    them, reading as cramped even with the extra vertical
                    room this card has. */}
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
