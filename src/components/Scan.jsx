import { useState, useEffect, useRef } from "react"
import GradientBackground from "./GradientBackground"

const Scan = () => {
  const [status, setStatus] = useState("loading")
  const hasFired = useRef(false)

  useEffect(() => {
    if (hasFired.current) return
    hasFired.current = true

    const doScan = async () => {
      try {
        const res = await fetch('http://100.91.121.31:3000/api/scan', { method: 'POST' })
        const data = await res.json()
        setStatus(data.status)
      } catch (err) {
        setStatus("error")
      }
    }
    doScan()
  }, [])

  return (
    <div className="relative z-0 min-h-screen flex items-center justify-center bg-slate-950">
      <GradientBackground />
      {status === "loading" && (
        <p className="text-xl text-slate-400">Loading...</p>
      )}
      {status === "started" && (
        <div className="text-center">
          <div className="text-6xl mb-4">✅</div>
          <p className="text-2xl font-bold text-emerald-400">Study session started!</p>
        </div>
      )}
      {status === "stopped" && (
        <div className="text-center">
          <div className="text-6xl mb-4">🛑</div>
          <p className="text-2xl font-bold text-red-400">Study session ended!</p>
        </div>
      )}
      {status === "error" && (
        <p className="text-xl text-red-400">Something went wrong</p>
      )}
    </div>
  )
}

export default Scan