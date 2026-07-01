import { useState, useEffect, useRef } from "react"
import { Link } from "react-router-dom"
import { motion } from "motion/react"
import SimpleBarChart from "./SimpleBarChart"
import GoalProgressRing from "./GoalProgressRing"
import AnimatedList from "./AnimatedList"
import GradientBackground from "./GradientBackground"
import StatCard from "./StatCard"
import StatusBadge from "./StatusBadge"
import Footer from "./Footer"
import { fadeUp, fadeLeft, stagger } from "../lib/animations"
import { formatHoursMinutes, formatDuration, computeStats } from "../lib/format"

const Dashboard = () => {
  const [sessions, setSessions] = useState([])
  const [dailyStats, setDailyStats] = useState([])
  const [dailyGoalMinutes, setDailyGoalMinutes] = useState(0)
  const [dailyMinimumMinutes, setDailyMinimumMinutes] = useState(0)
  const [leftColHeight, setLeftColHeight] = useState(null)
  const leftColRef = useRef(null)

  useEffect(() => {
    const el = leftColRef.current
    if (!el) return
    const observer = new ResizeObserver(([entry]) => {
      setLeftColHeight(entry.contentRect.height)
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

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
    const interval = setInterval(fetchDaily, 5000)
    return () => clearInterval(interval)
  }, [])

  useEffect(() => {
    const fetchSettings = async () => {
      const res = await fetch('http://localhost:3000/api/settings')
      const data = await res.json()
      setDailyGoalMinutes(data.dailyGoalMinutes)
      setDailyMinimumMinutes(data.dailyMinimumMinutes)
    }
    fetchSettings()
  }, [])

  const { todayMinutes, weeklyTotal, activeDays, average, streak } = computeStats(dailyStats)
  const metMinimum = todayMinutes >= dailyMinimumMinutes

  return (
    <div className="relative z-0 min-h-screen bg-slate-950 p-6 flex flex-col justify-center">
      <GradientBackground />
      <motion.div
        className="max-w-[96rem] mx-auto space-y-6 w-full"
        variants={stagger(0.15)}
        initial="hidden"
        animate="visible"
      >
        <motion.div variants={fadeUp} className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-blue-500 flex items-center justify-center text-lg">
              📊
            </div>
            <div>
              <h1 className="text-xl font-bold text-slate-100">TapStudy</h1>
              <p className="text-sm text-slate-400">Track your study sessions</p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <a
              href="#sessions"
              className="text-sm font-semibold px-4 py-2.5 rounded-xl bg-slate-900/60 backdrop-blur-xl border border-slate-800/60 text-slate-100 hover:border-blue-500 transition-colors"
            >
              History
            </a>
            <Link
              to="/scan"
              className="text-sm font-semibold px-4 py-2.5 rounded-xl bg-blue-500 text-white hover:bg-blue-400 transition-colors"
            >
              + New Session
            </Link>
          </div>
        </motion.div>

        <motion.div variants={stagger(0.15)} className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
          <motion.div variants={stagger(0.12)} ref={leftColRef} className="lg:col-span-2 space-y-6">
            <motion.div variants={stagger(0.07)} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
              <motion.div variants={fadeLeft}>
                <GoalProgressRing
                  current={todayMinutes}
                  goal={dailyGoalMinutes}
                  metMinimum={metMinimum}
                  label={`${metMinimum ? '✓ ' : ''}${formatHoursMinutes(todayMinutes)} / ${formatHoursMinutes(dailyGoalMinutes)}`}
                />
              </motion.div>
              <motion.div variants={fadeLeft}>
                <StatCard
                  label="Today"
                  value={formatHoursMinutes(todayMinutes)}
                  sublabel="Time studied"
                  icon="📖"
                  iconClass="bg-blue-500/10"
                />
              </motion.div>
              <motion.div variants={fadeLeft}>
                <StatCard
                  label="Weekly total"
                  value={formatHoursMinutes(weeklyTotal)}
                  sublabel={`${activeDays} active days`}
                  icon="Σ"
                  iconClass="bg-emerald-400/10 text-emerald-400"
                />
              </motion.div>
              <motion.div variants={fadeLeft}>
                <StatCard
                  label="Average / day"
                  value={formatHoursMinutes(average)}
                  sublabel="per active day"
                  icon="〜"
                  iconClass="bg-amber-400/10 text-amber-400"
                />
              </motion.div>
              <motion.div variants={fadeLeft}>
                <StatCard
                  label="Streak"
                  value={streak}
                  sublabel="day streak"
                  icon="🔥"
                  iconClass="bg-orange-400/10"
                />
              </motion.div>
            </motion.div>

            <motion.div
              variants={fadeUp}
              whileHover={{ y: -4 }}
              className="glow-card bg-slate-900/60 backdrop-blur-xl rounded-2xl p-5"
            >
              <h2 className="text-base font-semibold text-slate-100 mb-1">
                Study time per day
              </h2>
              <p className="text-xs text-slate-500 mb-2">Last 7 days</p>
              <SimpleBarChart data={dailyStats} />
            </motion.div>
          </motion.div>

          <motion.div
            variants={fadeUp}
            whileHover={{ y: -4 }}
            id="sessions"
            className="glow-card lg:col-span-1 bg-slate-900/60 backdrop-blur-xl rounded-2xl p-5 scroll-mt-6 flex flex-col h-[400px] lg:h-[var(--sessions-h,400px)]"
            style={leftColHeight ? { '--sessions-h': `${leftColHeight}px` } : undefined}
          >
            <div className="flex items-center justify-between mb-2 shrink-0">
              <h2 className="text-base font-semibold text-slate-100">Sessions</h2>
              <span className="text-xs text-slate-500">{sessions.length} total</span>
            </div>
            <div className="flex-1 min-h-0">
              <AnimatedList
                className="h-full"
                items={sessions.map(session => {
                  const active = !session.end_time
                  const duration = formatDuration(session.start_time, session.end_time)
                  return (
                    <div className="flex items-center justify-between gap-2 py-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <span className={`w-8 h-8 rounded-full flex items-center justify-center text-sm shrink-0 ${active ? "bg-emerald-400/10" : "bg-slate-800"}`}>
                          🕐
                        </span>
                        <div className="min-w-0">
                          <p className="text-sm text-slate-100 truncate">
                            Start: {new Date(session.start_time).toLocaleString('en-GB')}
                          </p>
                          <p className="text-xs text-slate-500 truncate">
                            {active
                              ? "Currently in progress"
                              : `End: ${new Date(session.end_time).toLocaleString('en-GB')}`}
                          </p>
                        </div>
                      </div>
                      <div className="flex flex-col items-end gap-1 shrink-0">
                        <span className="text-xs text-slate-400 font-mono">{duration || "–"}</span>
                        <StatusBadge active={active} />
                      </div>
                    </div>
                  )
                })}
                showGradients={true}
                enableArrowNavigation={true}
                displayScrollbar={true}
              />
            </div>
          </motion.div>
        </motion.div>

        <Footer />
      </motion.div>
    </div>
  )
}

export default Dashboard
