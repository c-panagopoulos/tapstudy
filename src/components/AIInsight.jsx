import { useEffect, useState } from "react"
import { IconSparkle } from "./icons"

// Fetched once per page load, not polled — this hits a local LLM, so we
// don't want to fire a generation on every 5s stats refresh like the rest
// of the dashboard does.
const AIInsight = () => {
  const [insight, setInsight] = useState(null)
  const [status, setStatus] = useState("loading")

  useEffect(() => {
    let cancelled = false
    const fetchInsight = async () => {
      try {
        const res = await fetch('/api/insights')
        if (!res.ok) throw new Error('insight request failed')
        const data = await res.json()
        if (!cancelled) {
          setInsight(data.insight)
          setStatus("ready")
        }
      } catch {
        if (!cancelled) setStatus("error")
      }
    }
    fetchInsight()
    return () => { cancelled = true }
  }, [])

  // Fail quietly — this is a nice-to-have, not core functionality. If Ollama
  // isn't running (e.g. local dev without the container), the dashboard
  // should look exactly like it did before this feature existed.
  if (status === "error") return null

  return (
    <div className="flex items-center gap-3 bg-ts-surface border border-ts-border rounded-2xl px-5 py-3">
      <IconSparkle className="text-ts-accent shrink-0" size={16} />
      <p className="text-sm text-ts-text-secondary">
        {status === "loading" ? "Thinking about your week…" : insight}
      </p>
    </div>
  )
}

export default AIInsight
