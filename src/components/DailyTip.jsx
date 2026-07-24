import { useEffect, useState } from "react"
import { motion } from "motion/react"
import { IconBulb } from "./icons"
import { fadeUp } from "../lib/animations"

const DailyTip = ({ refreshToken }) => {
  const [tip, setTip] = useState(null)
  const [rateLimited, setRateLimited] = useState(false)

  useEffect(() => {
    let cancelled = false
    fetch('/api/tips/daily')
      .then((res) => {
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

  if (!tip && !rateLimited) return null

  return (
    <motion.div
      variants={fadeUp}
      whileHover={{ y: -4 }}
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
