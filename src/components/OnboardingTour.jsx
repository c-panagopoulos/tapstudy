import { useEffect, useLayoutEffect, useRef, useState } from "react"
import { AnimatePresence, motion } from "motion/react"
import { Button } from "./animate-ui/components/buttons/button"

const STEPS = [
  {
    targetId: null,
    title: "Welcome",
    text: (readOnly) =>
      readOnly
        ? "You've already done this one - you opened tapstudy: an honest, low-friction record of where your study time actually goes. Everything you'll see in this tour is sample data for the demo, not anyone's real study history."
        : "You've already done this one - you opened tapstudy: an honest, low-friction record of where your study time actually goes.",
  },
  {
    targetId: "tour-logo",
    title: "Tap to start",
    text: (readOnly) =>
      readOnly
        ? "Tap an NFC tag to start a session, tap again to stop. No app to open, no timer to remember. On your own instance, not this read-only demo, a button does the same job if you don't have a tag handy."
        : "Tap an NFC tag to start a session, tap again to stop. No app to open, no timer to remember. No tag handy? The button on the right does the same job.",
  },
  {
    targetId: "tour-daily-goal",
    title: "Daily goal",
    text: () => "Your progress toward the daily target. Turns orange once you hit it.",
  },
  {
    targetId: "tour-daily-tip",
    title: "Daily tip",
    text: () =>
      "Grounded in real learning-science research (Dunlosky et al., 2013), not a random quote, and picked based on what's actually happening in your recent study pattern.",
  },
  {
    targetId: "tour-ai-insights",
    title: "AI Insights",
    text: () =>
      "A small AI model runs on this server and writes a short observation about recent study patterns. Nothing ever leaves the machine.",
  },
  {
    targetId: "tour-chart",
    title: "Study time chart",
    text: () => "Time studied per day, with 7/30/90-day views. Hover or tap a bar for the exact breakdown.",
  },
  {
    targetId: "sessions",
    title: "Sessions",
    text: (readOnly) =>
      readOnly
        ? "Every logged session. On a real, read-write instance you can edit or delete these for the inevitable forgotten tap. This demo is read-only, so they're look-only here."
        : "Every logged session, editable or deletable for the inevitable forgotten tap.",
  },
  {
    targetId: "tour-settings",
    title: "Settings",
    text: (readOnly) =>
      readOnly
        ? "Daily targets, plus an optional study goal (text, deadline, current topic) that feeds extra AI insights. You can peek in here too, just can't save changes in this demo."
        : "Daily targets, plus an optional study goal (text, deadline, current topic) that feeds extra AI insights.",
  },
]

const MARGIN = 16
const GAP = 16

const OnboardingTour = ({ open, onClose, readOnly }) => {
  const [step, setStep] = useState(1)
  const [prevOpen, setPrevOpen] = useState(open)
  const [pos, setPos] = useState({ top: 0, left: 0 })
  const panelRef = useRef(null)
  const previouslyFocusedRef = useRef(null)

  if (open !== prevOpen) {
    setPrevOpen(open)
    if (open) setStep(1)
  }

  const recomputePosition = () => {
    const panel = panelRef.current
    if (!panel) return
    const panelWidth = panel.offsetWidth
    const panelHeight = panel.offsetHeight
    const targetId = STEPS[step - 1].targetId
    const el = targetId ? document.getElementById(targetId) : null

    if (!el) {
      setPos({
        top: Math.max(MARGIN, window.innerHeight / 2 - panelHeight / 2),
        left: Math.max(MARGIN, window.innerWidth / 2 - panelWidth / 2),
      })
      return
    }

    const rect = el.getBoundingClientRect()
    const visibleBottom = Math.min(rect.bottom, window.innerHeight - MARGIN)
    let top = visibleBottom + GAP
    if (top + panelHeight > window.innerHeight - MARGIN) {
      const above = rect.top - panelHeight - GAP
      top = above >= MARGIN ? above : top
    }
    top = Math.min(Math.max(top, MARGIN), Math.max(MARGIN, window.innerHeight - panelHeight - MARGIN))

    let left = rect.left
    left = Math.min(Math.max(left, MARGIN), Math.max(MARGIN, window.innerWidth - panelWidth - MARGIN))

    setPos({ top, left })
  }

  useEffect(() => {
    if (!open) return
    const targetId = STEPS[step - 1].targetId
    const el = targetId ? document.getElementById(targetId) : null
    if (el) {
      el.classList.add("tour-highlight")
      el.scrollIntoView({ behavior: "smooth", block: "start" })
    }
    return () => {
      if (el) el.classList.remove("tour-highlight")
    }
  }, [open, step])

  useLayoutEffect(() => {
    if (!open) return
    recomputePosition()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, step])

  useEffect(() => {
    if (!open) return
    let raf = null
    const onScrollOrResize = () => {
      if (raf) return
      raf = requestAnimationFrame(() => {
        recomputePosition()
        raf = null
      })
    }
    window.addEventListener("scroll", onScrollOrResize, { passive: true, capture: true })
    window.addEventListener("resize", onScrollOrResize)
    return () => {
      window.removeEventListener("scroll", onScrollOrResize, { capture: true })
      window.removeEventListener("resize", onScrollOrResize)
      if (raf) cancelAnimationFrame(raf)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, step])

  useEffect(() => {
    if (open) {
      previouslyFocusedRef.current = document.activeElement
      panelRef.current?.focus()
    } else {
      previouslyFocusedRef.current?.focus?.()
    }
  }, [open])

  const handleKeyDown = (e) => {
    if (e.key === 'Escape') {
      e.stopPropagation()
      onClose()
    }
  }

  const isFirst = step === 1
  const isLast = step === STEPS.length
  const current = STEPS[step - 1]

  const indicatorStatus = (n) => {
    if (n === 1) return "complete"
    if (n < step) return "complete"
    if (n === step) return "active"
    return "inactive"
  }

  return (
    <AnimatePresence>
      {open ? (
        <motion.div
          ref={panelRef}
          role="dialog"
          aria-modal="false"
          aria-labelledby="tour-step-title"
          aria-describedby="tour-step-desc"
          tabIndex={-1}
          onKeyDown={handleKeyDown}
          initial={{ opacity: 0, scale: 0.96 }}
          animate={{ opacity: 1, scale: 1, top: pos.top, left: pos.left }}
          exit={{ opacity: 0, scale: 0.96 }}
          transition={{ type: "spring", duration: 0.5, bounce: 0.15 }}
          className="fixed w-[min(380px,calc(100vw-2rem))] z-50 bg-ts-surface border-2 border-ts-border-strong rounded-2xl p-5 shadow-[0_25px_50px_-12px_rgba(0,0,0,0.8)] outline-none"
        >
          <span className="sr-only">
            Step {step} of {STEPS.length}
          </span>
          <div aria-hidden="true" className="flex items-center justify-between mb-4">
            {STEPS.map((_, i) => {
              const n = i + 1
              const status = indicatorStatus(n)
              return (
                <div key={n} className="flex items-center flex-1 last:flex-none">
                  <motion.div
                    animate={status}
                    initial={false}
                    variants={{
                      inactive: { backgroundColor: "var(--color-ts-border-strong)", color: "var(--color-ts-text-faint)" },
                      active: { backgroundColor: "var(--color-ts-accent)", color: "var(--color-ts-accent-text)" },
                      complete: { backgroundColor: "var(--color-ts-accent)", color: "var(--color-ts-accent-text)" },
                    }}
                    transition={{ duration: 0.25 }}
                    className="w-5 h-5 shrink-0 rounded-full flex items-center justify-center text-[10px] font-medium"
                  >
                    {status === "complete" ? (
                      <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={3}>
                        <motion.path
                          initial={{ pathLength: 0 }}
                          animate={{ pathLength: 1 }}
                          transition={{ delay: 0.1, duration: 0.25 }}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          d="M5 13l4 4L19 7"
                        />
                      </svg>
                    ) : (
                      n
                    )}
                  </motion.div>
                  {n < STEPS.length ? (
                    <div className="flex-1 h-px mx-1 bg-ts-border-strong overflow-hidden">
                      <motion.div
                        className="h-full bg-ts-accent"
                        initial={false}
                        animate={{ width: n < step ? "100%" : "0%" }}
                        transition={{ duration: 0.3 }}
                      />
                    </div>
                  ) : null}
                </div>
              )
            })}
          </div>

          <div className="relative overflow-hidden min-h-[110px]" aria-live="polite">
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={step}
                initial={{ opacity: 0, x: 12 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -12 }}
                transition={{ duration: 0.2 }}
              >
                <h3 id="tour-step-title" className="text-sm font-semibold text-ts-text-primary mb-1.5">{current.title}</h3>
                <p id="tour-step-desc" className="text-sm text-ts-text-secondary leading-relaxed">{current.text(readOnly)}</p>
              </motion.div>
            </AnimatePresence>
          </div>

          <div className="flex items-center justify-between mt-4">
            <button
              onClick={onClose}
              className="text-xs text-ts-text-faint hover:text-ts-text-secondary transition-colors"
            >
              Skip
            </button>
            <div className="flex items-center gap-2">
              {isFirst ? null : (
                <Button variant="outline" size="sm" onClick={() => setStep((s) => s - 1)}>
                  Back
                </Button>
              )}
              <Button size="sm" onClick={() => (isLast ? onClose() : setStep((s) => s + 1))}>
                {isLast ? "Done" : "Next"}
              </Button>
            </div>
          </div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  )
}

export default OnboardingTour
