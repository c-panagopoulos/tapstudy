import { useEffect, useState } from "react"
import { motion } from "motion/react"
import { IconBulb } from "./icons"
import { fadeUp } from "../lib/animations"

// Fetched on mount and again whenever `refreshToken` changes (Dashboard
// bumps it when a session finishes). Unlike AIInsight, this never calls the
// LLM — the backend picks a curated tip deterministically (same tip all
// day) — so there's no loading delay worth showing.
const DailyTip = ({ refreshToken }) => {
  const [tip, setTip] = useState(null)

  useEffect(() => {
    let cancelled = false
    fetch('/api/tips/daily')
      .then((res) => {
        if (!res.ok) throw new Error('tip request failed')
        return res.json()
      })
      .then((data) => {
        if (!cancelled) setTip(data.tip)
      })
      .catch(() => {})
    return () => { cancelled = true }
  }, [refreshToken])

  // Fail quietly, same as AIInsight — a missing tip shouldn't be noticeable.
  if (!tip) return null

  return (
    <motion.div
      variants={fadeUp}
      whileHover={{ y: -4 }}
      className="flex items-center gap-3 bg-ts-surface border border-ts-border rounded-2xl px-5 py-3"
    >
      <IconBulb className="text-ts-accent shrink-0" size={16} />
      <p className="text-sm text-ts-text-secondary">{tip}</p>
    </motion.div>
  )
}

export default DailyTip
