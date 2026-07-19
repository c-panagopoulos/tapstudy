import { useEffect, useState } from "react"
import { motion } from "motion/react"
import { IconBulb } from "./icons"
import { fadeUp } from "../lib/animations"
import { useIsMobileLayout } from "../lib/useIsMobileLayout"
import { useScrollReveal } from "../lib/useScrollReveal"

// Fetched on mount and again whenever `refreshToken` changes (Dashboard
// bumps it when a session finishes). Unlike AIInsight, this never calls the
// LLM — the backend picks a curated tip deterministically (same tip all
// day) — so there's no loading delay worth showing.
const DailyTip = ({ refreshToken }) => {
  // Scroll-triggered entrance only below xl (see Dashboard.jsx, same
  // reasoning and threshold) — desktop keeps the original mount animation.
  const isMobileLayout = useIsMobileLayout()
  const reveal = useScrollReveal()
  const scrollRevealProps = isMobileLayout ? reveal : {}

  const [tip, setTip] = useState(null)
  const [rateLimited, setRateLimited] = useState(false)

  useEffect(() => {
    let cancelled = false
    fetch('/api/tips/daily')
      .then((res) => {
        // Same shared LLM rate-limit budget as AIInsight — a 429 means we
        // throttled ourselves, not that this feature is broken, so it gets
        // a visible message instead of silently vanishing like other
        // failures below.
        if (res.status === 429) {
          if (!cancelled) setRateLimited(true)
          return null
        }
        if (!res.ok) throw new Error('tip request failed')
        return res.json()
      })
      .then((data) => {
        if (!cancelled && data) setTip(data.tip)
      })
      .catch(() => {})
    return () => { cancelled = true }
  }, [refreshToken])

  // Fail quietly, same as AIInsight — a missing tip shouldn't be noticeable.
  if (!tip && !rateLimited) return null

  return (
    <motion.div
      variants={fadeUp}
      whileHover={{ y: -4 }}
      {...scrollRevealProps}
      className="flex items-center gap-3 bg-ts-surface border border-ts-border rounded-2xl px-5 py-4"
    >
      <IconBulb className="text-ts-accent shrink-0" size={16} />
      <p className="text-sm text-ts-text-secondary">
        {rateLimited ? "Too many requests to the AI just now — try again in a minute." : tip}
      </p>
    </motion.div>
  )
}

export default DailyTip
