import { useState, useEffect, useRef } from "react"
import { motion } from "motion/react"

const AnimatedCheck = () => (
  <svg width="96" height="96" viewBox="0 0 96 96" fill="none">
    <motion.circle
      cx="48"
      cy="48"
      r="44"
      stroke="#34d399"
      strokeWidth="4"
      initial={{ pathLength: 0, opacity: 0 }}
      animate={{ pathLength: 1, opacity: 1 }}
      transition={{ duration: 0.6, ease: "easeOut" }}
    />
    <motion.path
      d="M30 50l12 12 24-24"
      stroke="#34d399"
      strokeWidth="5"
      strokeLinecap="round"
      strokeLinejoin="round"
      initial={{ pathLength: 0 }}
      animate={{ pathLength: 1 }}
      transition={{ duration: 0.4, delay: 0.55, ease: "easeOut" }}
    />
  </svg>
)

const AnimatedStop = () => (
  <svg width="96" height="96" viewBox="0 0 96 96" fill="none">
    <motion.circle
      cx="48"
      cy="48"
      r="44"
      stroke="#f87171"
      strokeWidth="4"
      initial={{ pathLength: 0, opacity: 0 }}
      animate={{ pathLength: 1, opacity: 1 }}
      transition={{ duration: 0.6, ease: "easeOut" }}
    />
    <motion.rect
      x="34"
      y="34"
      width="28"
      height="28"
      rx="6"
      fill="#f87171"
      style={{ transformOrigin: "48px 48px" }}
      initial={{ scale: 0, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      transition={{ duration: 0.35, delay: 0.55, ease: "backOut" }}
    />
  </svg>
)

const Scan = () => {
  const [status, setStatus] = useState("loading")
  const hasFired = useRef(false)

  useEffect(() => {
    if (hasFired.current) return
    hasFired.current = true

    const doScan = async () => {
      try {
        const res = await fetch('/api/scan', { method: 'POST' })
        // A 429 (rate limited) or 403 (read-only deployment) body isn't
        // JSON — parsing it unconditionally would throw and land on the
        // same generic "error" state as a real failure, telling whoever
        // just tapped the tag nothing useful about what to do next.
        if (res.status === 429) return setStatus("rate-limited")
        if (!res.ok) return setStatus("error")
        const data = await res.json()
        setStatus(data.status)
      } catch {
        setStatus("error")
      }
    }
    doScan()
  }, [])

  return (
    <div className="relative z-0 min-h-screen flex items-center justify-center bg-ts-bg">
      {status === "loading" && (
        <p className="text-xl text-slate-400">Loading...</p>
      )}
      {status === "started" && (
        <div className="text-center">
          <div className="flex justify-center mb-4">
            <AnimatedCheck />
          </div>
          <p className="text-2xl font-bold text-emerald-400">Study session started!</p>
        </div>
      )}
      {status === "stopped" && (
        <div className="text-center">
          <div className="flex justify-center mb-4">
            <AnimatedStop />
          </div>
          <p className="text-2xl font-bold text-red-400">Study session ended!</p>
        </div>
      )}
      {status === "rate-limited" && (
        <p className="text-xl text-red-400">Too many taps — wait a minute and try again</p>
      )}
      {status === "error" && (
        <p className="text-xl text-red-400">Something went wrong</p>
      )}
    </div>
  )
}

export default Scan