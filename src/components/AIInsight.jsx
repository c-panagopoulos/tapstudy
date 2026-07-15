import { useEffect, useState } from "react"
import { motion } from "motion/react"
import { IconSparkle } from "./icons"
import { fadeUp } from "../lib/animations"

// Fetched on mount and again whenever `refreshToken` changes (Dashboard
// bumps it when a session finishes) — otherwise not polled, since this hits
// a local LLM and we don't want to fire a generation on every 5s stats
// refresh like the rest of the dashboard does.
const AIInsight = ({ refreshToken }) => {
  const [insights, setInsights] = useState([])
  const [status, setStatus] = useState("loading")

  useEffect(() => {
    let cancelled = false
    const fetchInsights = async () => {
      setStatus("loading")
      try {
        const res = await fetch('/api/insights')
        if (!res.ok) throw new Error('insights request failed')
        const data = await res.json()
        if (!cancelled) {
          setInsights(data.insights)
          setStatus("ready")
        }
      } catch {
        if (!cancelled) setStatus("error")
      }
    }
    fetchInsights()
    return () => { cancelled = true }
  }, [refreshToken])

  // Fail quietly — this is a nice-to-have, not core functionality. If Ollama
  // isn't running (e.g. local dev without the container), the dashboard
  // should look exactly like it did before this feature existed.
  if (status === "error") return null

  return (
    <motion.div
      variants={fadeUp}
      whileHover={{ y: -4 }}
      className="h-full bg-ts-surface border border-ts-border rounded-2xl px-5 py-4 flex flex-col"
    >
      <h2 className="shrink-0 text-base font-semibold text-ts-text-primary mb-1">
        <span className="text-ts-accent">AI</span> Insights
      </h2>
      <div className="flex-1 flex flex-col">
        {status === "loading" ? (
          <div className="flex-1 flex items-center gap-3">
            <IconSparkle className="text-ts-accent shrink-0" size={16} />
            <p className="text-sm text-ts-text-secondary">Thinking about your week…</p>
          </div>
        ) : (
          // Spreading rows edge-to-edge with justify-between only reads well
          // once there are enough of them — with fewer than 3 (all the
          // patterns don't always apply) it leaves one lone gap that looks
          // like a mistake rather than intentional spacing, so those cluster
          // centered instead.
          <div className={`flex-1 flex flex-col divide-y divide-ts-border ${insights.length >= 3 ? 'xl:justify-between' : 'xl:justify-center'}`}>
            {insights.map((text, i) => (
              <div key={i} className="flex items-center gap-3 py-3 xl:py-4">
                <IconSparkle className="text-ts-accent shrink-0" size={16} />
                <p className="text-sm text-ts-text-secondary">{text}</p>
              </div>
            ))}
          </div>
        )}
      </div>
    </motion.div>
  )
}

export default AIInsight
