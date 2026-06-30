import { useState, useEffect } from "react"
import { Routes, Route } from "react-router-dom"
import SimpleBarChart from "./components/SimpleBarChart"
import Scan from "./components/Scan"



const Dashboard = () => {
  const [sessions, setSessions] = useState([])
  const [dailyStats, setDailyStats] = useState([])

  useEffect(() => {
    const fetchSessions = async () => {
      const res = await fetch('http://localhost:3000/api/sessions')
      const data = await res.json()
      setSessions(data)
    }
    fetchSessions()
    const interval = setInterval(fetchSessions, 5000)
    return () => clearInterval(interval)
  }, [])

  useEffect(() => {
    const fetchDaily = async () => {
      const res = await fetch('http://localhost:3000/api/stats/daily')
      const data = await res.json()
      setDailyStats(data)
    }
    fetchDaily()
  }, [])

  return (
    <div className="min-h-screen bg-gray-50 p-6">
      <div className="max-w-3xl mx-auto space-y-6">
        <h1 className="text-2xl font-bold text-gray-800">NFC Study Tracker</h1>

        <div className="bg-white rounded-xl shadow p-4">
          <h2 className="text-lg font-semibold text-gray-700 mb-2">
            Λεπτά διαβάσματος ανά ημέρα
          </h2>
          <SimpleBarChart data={dailyStats} />
        </div>

        <div className="bg-white rounded-xl shadow p-4">
          <h2 className="text-lg font-semibold text-gray-700 mb-2">
            Sessions
          </h2>
          <div className="space-y-2">
            {sessions.map(session => (
              <div
                key={session.id}
                className="flex justify-between items-center border-b border-gray-100 py-2 text-sm text-gray-600"
              >
                <span>Start: {new Date(session.start_time).toLocaleString('el-GR')}</span>
                <span className={session.end_time ? "text-gray-500" : "text-green-600 font-medium"}>
                  {session.end_time ? new Date(session.end_time).toLocaleString('el-GR') : "Σε εξέλιξη..."}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}

const App = () => {
  return (
    <Routes>
      <Route path="/" element={<Dashboard />} />
      <Route path="/scan" element={<Scan />} />
    </Routes>
  )
}

export default App