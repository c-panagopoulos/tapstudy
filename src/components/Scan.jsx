import { useState, useEffect, useRef } from "react"

const Scan = () => {
  const [status, setStatus] = useState("loading") // loading | started | stopped | error
  const hasFired = useRef(false)

  useEffect(() => {
    if (hasFired.current) return
    hasFired.current = true

    const doScan = async () => {
      try {
        const res = await fetch('http://100.91.121.31:3000/api/scan', { method: 'POST' })
        const data = await res.json()
        setStatus(data.status) // "started" ή "stopped"
      } catch (err) {
        setStatus("error")
      }
    }
    doScan()
  }, [])

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-950">
      {status === "loading" && (
        <p className="text-xl text-slate-400">Φόρτωση...</p>
      )}
      {status === "started" && (
        <div className="text-center">
          <div className="text-6xl mb-4">✅</div>
          <p className="text-2xl font-bold text-emerald-400">Ξεκίνησε το διάβασμα!</p>
        </div>
      )}
      {status === "stopped" && (
        <div className="text-center">
          <div className="text-6xl mb-4">🛑</div>
          <p className="text-2xl font-bold text-red-400">Τελείωσε το διάβασμα!</p>
        </div>
      )}
      {status === "error" && (
        <p className="text-xl text-red-400">Κάτι πήγε στραβά</p>
      )}
    </div>
  )
}

export default Scan