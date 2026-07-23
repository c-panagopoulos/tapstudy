import { useState, useEffect, useRef } from "react"
import { motion } from "motion/react"
import NumberFlow from "@number-flow/react"

import AIInsight from "./AIInsight"
import DailyTip from "./DailyTip"
import SimpleBarChart from "./SimpleBarChart"
import ChartDescription from "./ChartDescription"
import GoalProgressRing from "./GoalProgressRing"
import AnimatedList from "./AnimatedList"
import AnimatedDuration from "./AnimatedDuration"
import EmptyState from "./EmptyState"
import StatCard from "./StatCard"
import Footer from "./Footer"
import SettingsSheet from "./SettingsSheet"
import { FlipButton, FlipButtonFront, FlipButtonBack } from "./animate-ui/primitives/buttons/flip"
import Toast from "./Toast"
import SessionActions from "./SessionActions"
import TapRippleLogo from "./TapRippleLogo"

import { IconClock, IconCalendarWeek, IconChartLine, IconFlame } from "./icons"
import { fadeUp, fadeLeft, stagger } from "../lib/animations"
import { formatDuration, formatSessionTime, computeStats } from "../lib/format"

const Dashboard = () => {
  const [sessions, setSessions] = useState([])
  const [sessionsLoaded, setSessionsLoaded] = useState(false)
  const [dailyStats, setDailyStats] = useState([])
  const [dailyStatsLoaded, setDailyStatsLoaded] = useState(false)
  const [dailyGoalMinutes, setDailyGoalMinutes] = useState(0)
  const [dailyMinimumMinutes, setDailyMinimumMinutes] = useState(0)
  const [goalText, setGoalText] = useState("")
  const [targetDate, setTargetDate] = useState("")
  const [currentTopic, setCurrentTopic] = useState("")
  const [readOnly, setReadOnly] = useState(false)
  const [timezone, setTimezone] = useState('UTC')
  const [toastMessage, setToastMessage] = useState(null)
  const [toastVariant, setToastVariant] = useState("success")
  const showError = (message) => {
    setToastVariant("error")
    setToastMessage(message)
  }
  const [leftColHeight, setLeftColHeight] = useState(null)
  const leftColRef = useRef(null)
  // Persisted so the chart doesn't silently reset to 7D on every reload
  // once someone has deliberately picked 30D/90D to look at a longer trend.
  const [chartRangeDays, setChartRangeDays] = useState(() => {
    const stored = Number(localStorage.getItem('tapstudy:chartRangeDays'))
    return [7, 30, 90].includes(stored) ? stored : 7
  })
  const selectChartRange = (days) => {
    setChartRangeDays(days)
    localStorage.setItem('tapstudy:chartRangeDays', String(days))
  }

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
    // A failed poll (rate limited, brief network blip) should just be
    // skipped, not wipe out already-loaded data — res.json() would throw on
    // express-rate-limit's plain-text 429 body anyway, so check res.ok
    // first rather than let that throw go uncaught.
    const fetchSessions = async () => {
      try {
        const res = await fetch('/api/sessions')
        if (!res.ok) return
        const data = await res.json()
        setSessions(data)
        setSessionsLoaded(true)
      } catch {
        // keep showing whatever was last successfully loaded
      }
    }
    fetchSessions()
    const interval = setInterval(fetchSessions, 5000)
    return () => clearInterval(interval)
  }, [])

  useEffect(() => {
    const fetchDaily = async () => {
      try {
        const res = await fetch(`/api/stats/daily?days=${chartRangeDays}`)
        if (!res.ok) return
        const data = await res.json()
        setDailyStats(data)
        setDailyStatsLoaded(true)
      } catch {
        // keep showing whatever was last successfully loaded
      }
    }
    fetchDaily()
    const interval = setInterval(fetchDaily, 5000)
    return () => clearInterval(interval)
  }, [chartRangeDays])

  useEffect(() => {
    const fetchSettings = async () => {
      try {
        const res = await fetch('/api/settings')
        // Unlike the sessions/dailyStats polls below, this effect only ever
        // runs once (mount only, no setInterval) — a silent failure here
        // isn't "wait for the next poll to recover", it's the defaults
        // sticking for the rest of the visit. Worth a toast rather than
        // leaving the user looking at a "0 minute goal" they never set.
        if (!res.ok) {
          showError(
            res.status === 429
              ? "Too many requests - try again in a moment"
              : "Couldn't load your settings, try refreshing"
          )
          return
        }
        const data = await res.json()
        setDailyGoalMinutes(data.dailyGoalMinutes)
        setDailyMinimumMinutes(data.dailyMinimumMinutes)
        setGoalText(data.goalText || "")
        setTargetDate(data.targetDate || "")
        setCurrentTopic(data.currentTopic || "")
        setReadOnly(data.readOnly)
        setTimezone(data.timezone || 'UTC')
      } catch {
        showError("Couldn't load your settings, try refreshing")
      }
    }
    fetchSettings()
  }, [])

  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const interval = setInterval(() => setNow(Date.now()), 5000)
    return () => clearInterval(interval)
  }, [])

  const activeSession = sessions.find(session => !session.end_time)
  const isLive = !!activeSession
  const todaySessionCount = sessions.filter(
    session => new Date(session.start_time).toDateString() === new Date().toDateString()
  ).length

  // Same action an NFC tap would trigger — toggles the open session — but
  // fired directly from the dashboard instead of routing to /scan. Refetch
  // right away so the button label/live indicator/list update immediately
  // instead of waiting for the next 5s poll.
  const toggleSession = async () => {
    try {
      const scanRes = await fetch('/api/scan', { method: 'POST' })
      // A failed scan means the toggle never actually happened server-side
      // — say so, rather than leaving the button looking like it silently
      // ignored the click (this is what abuse-testing the flip animation
      // surfaced: rapid clicks blow through the rate limit, scan 429s, and
      // with no feedback the button just looked stuck).
      if (!scanRes.ok) {
        showError(
          scanRes.status === 429
            ? "Too many requests - try again in a moment"
            : "Couldn't update the session, try again"
        )
        return
      }
      const [sessionsRes, dailyRes] = await Promise.all([
        fetch('/api/sessions'),
        fetch(`/api/stats/daily?days=${chartRangeDays}`)
      ])
      // The scan itself went through even if these follow-up refetches get
      // rate limited — leave sessions/dailyStats as they are and let the
      // next 5s poll (fetchSessions/fetchDaily above) pick up the real
      // state once the limit window clears, instead of crashing on a
      // non-JSON 429 body.
      if (sessionsRes.ok) setSessions(await sessionsRes.json())
      if (dailyRes.ok) setDailyStats(await dailyRes.json())
    } catch {
      showError("Couldn't update the session, try again")
    }
  }

  // Passed to SessionActions so an edit/delete refreshes the list and every
  // stat derived from it right away, same as toggleSession does above.
  const refreshAfterSessionEdit = async () => {
    try {
      const [sessionsRes, dailyRes] = await Promise.all([
        fetch('/api/sessions'),
        fetch(`/api/stats/daily?days=${chartRangeDays}`)
      ])
      if (sessionsRes.ok) setSessions(await sessionsRes.json())
      if (dailyRes.ok) setDailyStats(await dailyRes.json())
      // Editing/deleting a session can change the facts behind the AI
      // insights (e.g. fixing that forgotten 9-hour session) — bump the token
      // so AIInsight refetches. The backend's own cache still no-ops this
      // into an instant response if the edit didn't actually change anything
      // the LLM sees.
      setInsightsToken((k) => k + 1)
    } catch {
      // sessions/dailyStats just keep showing their last-known values
    }
  }

  // Mirror the same "is a session running" signal that already drives the
  // Sessions list and the Today stat card into the logo, instead of
  // tracking session state separately.
  const [prevIsLive, setPrevIsLive] = useState(isLive)
  const [collapsing, setCollapsing] = useState(false)
  // Bumped whenever a session just finished, and passed to AIInsight/
  // DailyTip below as a prop their own effects depend on, so they refetch.
  // Without this they'd keep showing whatever they loaded on the very
  // first page load until a manual refresh, even though the stats behind
  // them just changed.
  const [insightsToken, setInsightsToken] = useState(0)
  if (isLive !== prevIsLive) {
    setPrevIsLive(isLive)
    if (prevIsLive && !isLive) {
      setCollapsing(true)
      setInsightsToken((k) => k + 1)
    }
  }
  const logoStatus = collapsing ? "collapsing" : (isLive ? "live" : "idle")

  // Stats update on the same interval as the sessions/dailyStats polling
  // above (every 5s) — the daily-stats endpoint only counts finished
  // sessions, so an in-progress session's elapsed time is added in here to
  // keep Today/Weekly total/Streak/Daily goal moving while it's running.
  const liveMinutesToday = activeSession
    ? (now - new Date(activeSession.start_time).getTime()) / 60000
    : 0

  const { todayMinutes, periodTotal, activeDays, average, streak } = computeStats(dailyStats, liveMinutesToday, timezone)
  const periodLabel = chartRangeDays === 7 ? "Weekly total" : `${chartRangeDays}-day total`
  const metMinimum = todayMinutes >= dailyMinimumMinutes

  return (
    <div className="relative z-0 min-h-screen bg-ts-bg p-6 flex flex-col justify-center">
      <motion.div
        className="max-w-[1440px] mx-auto space-y-6 w-full"
        variants={stagger(0.15)}
        initial="hidden"
        animate="visible"
      >
        <motion.div variants={fadeUp} className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <TapRippleLogo
              status={logoStatus}
              onCollapseEnd={() => setCollapsing(false)}
            />
            <div>
              <h1 className="text-base font-medium text-ts-text-primary">tapstudy</h1>
              <p className="text-xs text-ts-text-muted">tap to start, tap to stop</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {/* Settings is always visible, even read-only - a visitor can
                see what the daily goal / study goal actually are (the
                AI insights already reference them) instead of the whole
                panel just being unexplained. Only the start/stop toggle
                (a real mutation with no meaningful "view-only" version)
                gets replaced by the read-only badge below. */}
            <SettingsSheet
              readOnly={readOnly}
              dailyGoalMinutes={dailyGoalMinutes}
              dailyMinimumMinutes={dailyMinimumMinutes}
              goalText={goalText}
              targetDate={targetDate}
              currentTopic={currentTopic}
              onSaved={(data) => {
                setDailyGoalMinutes(data.dailyGoalMinutes)
                setDailyMinimumMinutes(data.dailyMinimumMinutes)
                setGoalText(data.goalText || "")
                setTargetDate(data.targetDate || "")
                setCurrentTopic(data.currentTopic || "")
                // Goal/topic now feed the insight facts (unlike the
                // numeric fields, which never have) — refetch so a saved
                // goal shows up immediately instead of on next reload.
                setInsightsToken((k) => k + 1)
                setToastVariant("success")
                setToastMessage("Settings saved")
              }}
            />
            {readOnly ? (
              <span className="text-[13px] font-medium px-3.5 py-[7px] rounded-lg bg-ts-surface border border-ts-border text-ts-text-secondary">
                Live demo - read only
              </span>
            ) : (
                <FlipButton
                  flipped={isLive}
                  onClick={toggleSession}
                  className="text-[13px] font-medium hover:opacity-90 transition-opacity"
                >
                  {/* Background lives on each face, not the shared FlipButton
                      wrapper — the two faces need different colors (accent
                      vs. destructive) so the flip is actually visible, not
                      just the same-colored button with different text.
                      Shorter label below sm: "+ New session" wrapped to two
                      lines on narrow phones, making this button taller than
                      the fixed-height gear icon next to it and breaking
                      their alignment — whitespace-nowrap alone would've
                      just let it overflow instead of wrapping. */}
                  <FlipButtonFront className="px-3.5 py-[7px] rounded-lg bg-ts-accent text-ts-accent-text whitespace-nowrap">
                    <span className="sm:hidden">+ New</span>
                    <span className="hidden sm:inline">+ New session</span>
                  </FlipButtonFront>
                  <FlipButtonBack className="px-3.5 py-[7px] rounded-lg bg-destructive text-white whitespace-nowrap">
                    <span className="sm:hidden">Stop</span>
                    <span className="hidden sm:inline">Stop session</span>
                  </FlipButtonBack>
                </FlipButton>
            )}
          </div>
        </motion.div>

        <motion.div
          variants={stagger(0.15)}
          className="grid grid-cols-1 xl:grid-cols-[280px_minmax(0,1fr)_280px] gap-6 items-start"
        >
          <motion.div
            variants={stagger(0.1)}
            className="flex flex-col gap-3 xl:h-[var(--sidebar-h,auto)]"
            style={leftColHeight ? { '--sidebar-h': `${leftColHeight}px` } : undefined}
          >
            <div className="shrink-0">
              <DailyTip refreshToken={insightsToken} />
            </div>
            <div className="flex-1 min-h-0">
              <AIInsight refreshToken={insightsToken} />
            </div>
          </motion.div>

          <motion.div variants={stagger(0.12)} ref={leftColRef} className="space-y-6">
            {/* auto-fit instead of fixed md:/lg: column counts — those left
                an awkward gap between breakpoints (foldables, tablets like
                ~820-850px) where 3 columns stretched each of these 5 small
                cards way wider than their content needs. auto-fit sizes
                columns off actual available width at any viewport, and
                since there are only ever 5 items, it can never produce more
                than 5 columns regardless of screen size.
                The 130px floor used to be tuned tight enough that ordinary
                laptop widths (~1360-1440px, where the xl 3-column page
                layout narrows this column to 550-700px) landed on exactly
                4 of the 5 columns instead of all 5, leaving the last card
                stranded alone with empty space beside it. 110px (plus the
                280px, was 320px, sidebar columns above) keeps 5 columns
                fitting in a single row across that whole common-laptop
                range with room to spare, so the bad wraps below-5 just
                don't come up in practice anymore. */}
            <motion.div
              variants={stagger(0.07)}
              className="grid grid-cols-[repeat(auto-fit,minmax(110px,1fr))] gap-3"
            >
              <motion.div variants={fadeLeft}>
                <GoalProgressRing
                  current={todayMinutes}
                  goal={dailyGoalMinutes}
                  metMinimum={metMinimum}
                />
              </motion.div>
              <motion.div variants={fadeLeft}>
                <StatCard
                  label="Today"
                  value={<AnimatedDuration minutes={todayMinutes} />}
                  sublabel="Time studied"
                  icon={IconClock}
                />
              </motion.div>
              <motion.div variants={fadeLeft}>
                <StatCard
                  label={periodLabel}
                  value={<AnimatedDuration minutes={periodTotal} />}
                  sublabel={`${activeDays} active days`}
                  icon={IconCalendarWeek}
                />
              </motion.div>
              <motion.div variants={fadeLeft}>
                <StatCard
                  label="Average/day"
                  value={<AnimatedDuration minutes={average} />}
                  sublabel="per active day"
                  icon={IconChartLine}
                />
              </motion.div>
              <motion.div variants={fadeLeft}>
                <StatCard
                  label="Streak"
                  value={<NumberFlow value={streak} />}
                  sublabel="day streak"
                  icon={IconFlame}
                  accent
                />
              </motion.div>
            </motion.div>

            <motion.div
              variants={fadeUp}
              whileHover={{ y: -4 }}
              className="bg-ts-surface border border-ts-border rounded-2xl pt-5 px-5 pb-2"
            >
              <div className="flex items-center justify-between mb-1">
                <h2 className="text-base font-semibold text-ts-text-primary">
                  Study time per day
                </h2>
                <div className="flex items-center gap-0.5 bg-ts-bg rounded-lg p-0.5 shrink-0">
                  {[7, 30, 90].map((days) => (
                    <button
                      key={days}
                      onClick={() => selectChartRange(days)}
                      className={`text-[11px] font-medium px-2.5 py-1 rounded-md transition-colors ${
                        chartRangeDays === days
                          ? 'bg-ts-accent text-ts-accent-text'
                          : 'text-ts-text-faint hover:text-ts-text-primary'
                      }`}
                    >
                      {days}D
                    </button>
                  ))}
                </div>
              </div>
              <p className="text-xs text-ts-text-faint mb-5">Last {chartRangeDays} days</p>
              <ChartDescription refreshToken={insightsToken} chartRangeDays={chartRangeDays} />
              {!dailyStatsLoaded ? (
                <EmptyState title="Couldn't load your stats" message="Try refreshing the page." />
              ) : dailyStats.length === 0 ? (
                <EmptyState
                  title="No study time recorded yet"
                  message="Tap your NFC tag or press “+ New session” to start your first session."
                />
              ) : (
                <SimpleBarChart data={dailyStats} aria-describedby="study-chart-desc" />
              )}
            </motion.div>
          </motion.div>

          <motion.div
            variants={fadeUp}
            whileHover={{ y: -4 }}
            id="sessions"
            className="bg-ts-surface border border-ts-border rounded-2xl p-5 scroll-mt-6 flex flex-col h-[400px] xl:h-[var(--sessions-h,400px)]"
            style={leftColHeight ? { '--sessions-h': `${leftColHeight}px` } : undefined}
          >
            <div className="flex items-center justify-between mb-2 shrink-0">
              <h2 className="text-base font-semibold text-ts-text-primary">Sessions</h2>
              {sessionsLoaded ? (
                <span className="text-xs text-ts-text-faint">
                  <NumberFlow value={sessions.length} suffix=" total" />
                  {todaySessionCount > 0 ? (
                    <>
                      {" · "}
                      <span className="text-ts-accent font-medium">
                        <NumberFlow value={todaySessionCount} suffix=" today" />
                      </span>
                    </>
                  ) : null}
                </span>
              ) : null}
            </div>
            <div className="flex-1 min-h-0">
              {!sessionsLoaded ? (
                <EmptyState title="Couldn't load sessions" message="Try refreshing the page." />
              ) : sessions.length === 0 ? (
                <EmptyState
                  title="No sessions yet"
                  message="Tap your NFC tag or press “+ New session” to get started."
                />
              ) : (
              <AnimatedList
                className="h-full"
                divider
                items={sessions.map((session) => {
                  const active = !session.end_time
                  const duration = formatDuration(session.start_time, session.end_time)
                  return (
                      <div className="group flex items-center justify-between gap-2 py-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="w-1.5 h-1.5 rounded-full shrink-0 bg-ts-text-faint" />
                        <div className="min-w-0">
                          <p className="text-sm text-ts-text-primary truncate">
                            {formatSessionTime(session.start_time, timezone)}
                          </p>
                          <p className="text-xs text-ts-text-faint truncate">
                            {active ? "currently in progress" : "completed"}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <div className="text-right">
                          {active ? (
                            // Same idea as the logo's own running animation
                            // (TapRippleLogo), but that one sits on the far
                            // side of the screen and is easy to miss — this
                            // puts a matching ripple right where the eye
                            // already is while scanning the session list.
                            <span className="relative inline-flex h-2.5 w-2.5">
                              <span className="sr-only">Live</span>
                              <span
                                className="absolute inline-flex h-full w-full animate-ping rounded-full opacity-75"
                                style={{ backgroundColor: 'var(--color-ts-success)' }}
                              />
                              <span
                                className="relative inline-flex h-2.5 w-2.5 rounded-full"
                                style={{ backgroundColor: 'var(--color-ts-success)' }}
                              />
                            </span>
                          ) : (
                            <>
                              <p className="text-xs text-ts-text-muted font-mono">{duration || "–"}</p>
                              <p className="text-xs text-ts-text-faint">duration</p>
                            </>
                          )}
                        </div>
                        {!active && !readOnly ? (
                          <SessionActions session={session} onChanged={refreshAfterSessionEdit} />
                        ) : null}
                      </div>
                    </div>
                  )
                })}
                showGradients={true}
                enableArrowNavigation={true}
                displayScrollbar={true}
              />
              )}
            </div>
          </motion.div>
        </motion.div>

        <Footer />
      </motion.div>
      <Toast message={toastMessage} variant={toastVariant} onDismiss={() => setToastMessage(null)} />
    </div>
  )
}

export default Dashboard
