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

const inputClassName =
  "w-24 text-center bg-ts-bg border border-ts-border rounded-lg px-3 py-2 text-sm text-ts-text-primary focus:outline-none focus:border-ts-accent [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"

const textInputClassName =
  "w-full bg-ts-bg border border-ts-border rounded-lg px-3 py-2 text-sm text-ts-text-primary focus:outline-none focus:border-ts-accent"

const textareaClassName = `${textInputClassName} resize-none`

// Local edit buffer only re-syncs from props when the sheet opens, so
// re-opening after a cancel always starts from the last saved values
// instead of whatever was typed (but not saved) last time it was open.
const SettingsSheet = ({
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
  const [targetDateInput, setTargetDateInput] = useState(targetDate || "")
  const [currentTopicInput, setCurrentTopicInput] = useState(currentTopic || "")
  const [saving, setSaving] = useState(false)

  if (open !== prevOpen) {
    setPrevOpen(open)
    if (open) {
      setGoal(String(dailyGoalMinutes))
      setMinimum(String(dailyMinimumMinutes))
      setGoalTextInput(goalText || "")
      setTargetDateInput(targetDate || "")
      setCurrentTopicInput(currentTopic || "")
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
      if (!res.ok) throw new Error('save failed')
      const data = await res.json()
      onSaved(data)
      setOpen(false)
    } catch {
      // Nice-to-have dialog, not core functionality — leave it open with
      // whatever the user typed so they can just retry.
    } finally {
      setSaving(false)
    }
  }

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <button
          aria-label="Settings"
          className="p-2 rounded-lg border border-ts-border text-ts-text-muted hover:text-ts-text-primary hover:border-ts-border-strong transition-colors"
        >
          <Settings size={16} />
        </button>
      </SheetTrigger>
      <SheetContent
        onKeyDown={handleContentKeyDown}
        className="bg-ts-surface border-ts-border w-[380px] sm:max-w-md"
      >
        <SheetHeader>
          <SheetTitle>Settings</SheetTitle>
          <SheetDescription>Set your daily study targets and goal.</SheetDescription>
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
                className={textareaClassName}
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="text-sm text-ts-text-secondary">Target date (optional)</span>
              <input
                type="date"
                value={targetDateInput}
                onChange={(e) => setTargetDateInput(e.target.value)}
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
                className={textInputClassName}
              />
            </label>
          </div>
        </div>

        <SheetFooter className="flex-row justify-end">
          <button
            onClick={() => setOpen(false)}
            // border-ts-border (used elsewhere for this same "quiet
            // button" look) is nearly invisible here specifically — this
            // button sits on the sheet's ts-surface background, and the
            // two colors are too close in lightness to read as an outline;
            // border-ts-border-strong is what actually shows up against it.
            className="text-[13px] font-medium px-3.5 py-[7px] rounded-lg border border-ts-border-strong text-ts-text-secondary hover:text-ts-text-primary transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={handleSave}
            disabled={saving}
            className="text-[13px] font-medium px-3.5 py-[7px] rounded-lg bg-ts-accent text-ts-accent-text hover:opacity-90 transition-opacity disabled:opacity-50"
          >
            {saving ? "Saving…" : "Save changes"}
          </button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  )
}

export default SettingsSheet
