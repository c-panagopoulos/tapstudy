import { useState } from "react"
import { Settings } from "lucide-react"
import {
  Sheet,
  SheetTrigger,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
  SheetFooter,
} from "./animate-ui/components/radix/sheet"
import { Button } from "./animate-ui/components/buttons/button"

const MAX_MINUTES = 24 * 60 // a day is the only sane upper bound for a daily target
const MAX_GOAL_LENGTH = 200
const MAX_TOPIC_LENGTH = 100

// Digits only, clamped to 24h — keeps state always valid so there's nothing
// to reject at save time, rather than accepting bad input and erroring later.
const sanitizeMinutes = (raw) => {
  const digits = raw.replace(/\D/g, "")
  if (digits === "") return ""
  return String(Math.min(MAX_MINUTES, Number(digits)))
}

// <input type="date">'s value/min are always "YYYY-MM-DD" regardless of
// locale — using the Date object's local getters (not toISOString, which is
// UTC) keeps "today" meaning the day it actually is wherever this form is
// being filled out, same reasoning as SessionActions' toLocalInputValue.
const toDateInputValue = (date) => {
  const pad = (n) => String(n).padStart(2, "0")
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}
const todayDateValue = () => toDateInputValue(new Date())
// No goal date set yet gets a one-week-out suggestion instead of a blank
// field — a starting point to adjust rather than an empty picker, since
// most goals have *some* rough deadline in mind.
const defaultTargetDateValue = () => {
  const d = new Date()
  d.setDate(d.getDate() + 7)
  return toDateInputValue(d)
}

const inputClassName =
  "w-24 text-center bg-ts-bg border border-ts-border rounded-lg px-3 py-2 text-sm text-ts-text-primary focus:outline-none focus:border-ts-accent disabled:opacity-50 disabled:cursor-not-allowed [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"

const textInputClassName =
  "w-full bg-ts-bg border border-ts-border rounded-lg px-3 py-2 text-sm text-ts-text-primary focus:outline-none focus:border-ts-accent disabled:opacity-50 disabled:cursor-not-allowed"

const textareaClassName = `${textInputClassName} resize-none`

// Local edit buffer only re-syncs from props when the sheet opens, so
// re-opening after a cancel always starts from the last saved values
// instead of whatever was typed (but not saved) last time it was open.
const SettingsSheet = ({
  readOnly = false,
  dailyGoalMinutes,
  dailyMinimumMinutes,
  goalText,
  targetDate,
  currentTopic,
  onSaved,
}) => {
  const [open, setOpen] = useState(false)
  const [prevOpen, setPrevOpen] = useState(open)
  const [goal, setGoal] = useState(String(dailyGoalMinutes))
  const [minimum, setMinimum] = useState(String(dailyMinimumMinutes))
  const [goalTextInput, setGoalTextInput] = useState(goalText || "")
  const [targetDateInput, setTargetDateInput] = useState(targetDate || defaultTargetDateValue())
  const [currentTopicInput, setCurrentTopicInput] = useState(currentTopic || "")
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)

  if (open !== prevOpen) {
    setPrevOpen(open)
    if (open) {
      setGoal(String(dailyGoalMinutes))
      setMinimum(String(dailyMinimumMinutes))
      setGoalTextInput(goalText || "")
      setTargetDateInput(targetDate || defaultTargetDateValue())
      setCurrentTopicInput(currentTopic || "")
      setError(null)
    }
  }

  // Same underlying Radix Dialog focus trap as the settings dialog this
  // replaced — Tab doesn't advance past the first element on its own, so we
  // cycle focus ourselves among the sheet's actual interactive elements.
  const handleContentKeyDown = (e) => {
    if (e.key !== "Tab") return
    const focusable = Array.from(
      e.currentTarget.querySelectorAll('input, textarea, button:not([data-slot="sheet-close"])')
    )
    const currentIndex = focusable.indexOf(document.activeElement)
    if (currentIndex === -1) return
    e.preventDefault()
    const delta = e.shiftKey ? -1 : 1
    const nextIndex = (currentIndex + delta + focusable.length) % focusable.length
    focusable[nextIndex].focus()
  }

  const handleSave = async () => {
    setSaving(true)
    setError(null)
    try {
      const res = await fetch('/api/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          dailyGoalMinutes: goal === "" ? 0 : Number(goal),
          dailyMinimumMinutes: minimum === "" ? 0 : Number(minimum),
          goalText: goalTextInput.trim(),
          targetDate: targetDateInput === "" ? null : targetDateInput,
          currentTopic: currentTopicInput.trim(),
        }),
      })
      if (!res.ok) {
        throw new Error(res.status === 429 ? "Too many requests - try again in a moment" : "Save failed, try again")
      }
      const data = await res.json()
      onSaved(data)
      setOpen(false)
    } catch (err) {
      // Leave the sheet open with whatever was typed so they can just
      // retry, but say why it didn't save instead of failing silently.
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        {/* Every other icon-only button on the dashboard (session edit/
            delete) is faint by default and brightens on hover — this one
            had no color override at all, so it just inherited the ambient
            near-white foreground color and stood out as looking "off". */}
        <Button
          variant="outline"
          size="icon"
          aria-label="Settings"
          className="text-ts-text-faint hover:text-ts-text-primary"
        >
          <Settings size={16} />
        </Button>
      </SheetTrigger>
      <SheetContent
        onKeyDown={handleContentKeyDown}
        // Radix focuses the first focusable element on open by default —
        // here that's the "Daily goal" text input, which pops the mobile
        // keyboard open immediately for no reason the moment you open
        // Settings. Focus the panel itself instead (Radix already makes it
        // focusable for exactly this case) so nothing is focused until you
        // actually tap a field.
        onOpenAutoFocus={(e) => {
          e.preventDefault()
          e.currentTarget.focus()
        }}
        // Fixed 380px overflowed off the left edge on anything narrower
        // than that (e.g. a folded Galaxy Z Fold at 344px) since the sheet
        // is fixed to the right edge — width now tracks the viewport with
        // a small margin below the sm breakpoint, fixed 380px above it.
        className="bg-ts-surface border-ts-border w-[calc(100%-2rem)] sm:w-[380px]"
      >
        <SheetHeader>
          <SheetTitle>Settings</SheetTitle>
          <SheetDescription>
            {readOnly
              ? "View only in this read-only demo."
              : "Set your daily study targets and goal."}
          </SheetDescription>
        </SheetHeader>

        <div className="flex-1 min-h-0 overflow-y-auto flex flex-col gap-5 px-4 scrollbar-surface">
          <div className="flex flex-col gap-3">
            <span className="text-xs font-medium text-ts-text-muted uppercase tracking-wide">
              Daily targets
            </span>
            <label className="flex items-center justify-between gap-3">
              <span className="text-sm text-ts-text-secondary">Daily goal (minutes)</span>
              <input
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                value={goal}
                onChange={(e) => setGoal(sanitizeMinutes(e.target.value))}
                disabled={readOnly}
                className={inputClassName}
              />
            </label>
            <label className="flex items-center justify-between gap-3">
              <span className="text-sm text-ts-text-secondary">Daily minimum (minutes)</span>
              <input
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                value={minimum}
                onChange={(e) => setMinimum(sanitizeMinutes(e.target.value))}
                disabled={readOnly}
                className={inputClassName}
              />
            </label>
          </div>

          <div className="h-px bg-ts-border" />

          <div className="flex flex-col gap-3">
            <span className="text-xs font-medium text-ts-text-muted uppercase tracking-wide">
              Study goal
            </span>
            <label className="flex flex-col gap-1.5">
              <span className="text-sm text-ts-text-secondary">Goal</span>
              <textarea
                rows={3}
                maxLength={MAX_GOAL_LENGTH}
                value={goalTextInput}
                onChange={(e) => setGoalTextInput(e.target.value)}
                placeholder="e.g. Pass the AWS certification exam"
                disabled={readOnly}
                className={textareaClassName}
              />
              <span className="self-end text-[11px] text-ts-text-faint">
                {goalTextInput.length}/{MAX_GOAL_LENGTH}
              </span>
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="text-sm text-ts-text-secondary">Target date (optional)</span>
              <input
                type="date"
                // Native date inputs format themselves per the element's
                // lang, not the app's — the document is lang="en" (plain
                // en resolves to US-style m/d/y), which read as confusing.
                // en-GB gets d/m/y without changing the page's actual lang.
                lang="en-GB"
                min={todayDateValue()}
                value={targetDateInput}
                onChange={(e) => {
                  // min only grays out past dates in the native picker — it
                  // doesn't stop one from being typed in directly, so clamp
                  // here too rather than relying on the browser alone.
                  const value = e.target.value
                  setTargetDateInput(value && value < todayDateValue() ? todayDateValue() : value)
                }}
                disabled={readOnly}
                className={textInputClassName}
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="text-sm text-ts-text-secondary">Current topic (optional)</span>
              <input
                type="text"
                maxLength={MAX_TOPIC_LENGTH}
                value={currentTopicInput}
                onChange={(e) => setCurrentTopicInput(e.target.value)}
                placeholder="e.g. IAM policies"
                disabled={readOnly}
                className={textInputClassName}
              />
            </label>
          </div>
        </div>

        {error ? <p className="text-sm text-red-400 px-4">{error}</p> : null}
        <SheetFooter className="flex-row justify-end">
          {/* outline variant's default bg-background/border are tuned for
              sitting on the page background — too low-contrast against this
              sheet's lighter ts-surface panel, so override both here. */}
          <Button
            variant="outline"
            size="sm"
            onClick={() => setOpen(false)}
            className="bg-transparent border-ts-border-strong"
          >
            {readOnly ? "Close" : "Cancel"}
          </Button>
          {readOnly ? null : (
            <Button size="sm" onClick={handleSave} disabled={saving}>
              {saving ? "Saving…" : "Save changes"}
            </Button>
          )}
        </SheetFooter>
      </SheetContent>
    </Sheet>
  )
}

export default SettingsSheet
