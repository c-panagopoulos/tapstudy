import { useState } from "react"
import { Settings } from "lucide-react"
import {
  Dialog,
  DialogTrigger,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "./animate-ui/components/radix/dialog"

const MAX_MINUTES = 24 * 60 // a day is the only sane upper bound for a daily target

// Digits only, clamped to 24h — keeps state always valid so there's nothing
// to reject at save time, rather than accepting bad input and erroring later.
const sanitizeMinutes = (raw) => {
  const digits = raw.replace(/\D/g, "")
  if (digits === "") return ""
  return String(Math.min(MAX_MINUTES, Number(digits)))
}

const inputClassName =
  "w-24 text-center bg-ts-bg border border-ts-border rounded-lg px-3 py-2 text-sm text-ts-text-primary focus:outline-none focus:border-ts-accent [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"

// Local edit buffer only re-syncs from props when the dialog opens, so
// re-opening after a cancel always starts from the last saved values
// instead of whatever was typed (but not saved) last time it was open.
const SettingsDialog = ({ dailyGoalMinutes, dailyMinimumMinutes, onSaved }) => {
  const [open, setOpen] = useState(false)
  const [prevOpen, setPrevOpen] = useState(open)
  const [goal, setGoal] = useState(String(dailyGoalMinutes))
  const [minimum, setMinimum] = useState(String(dailyMinimumMinutes))
  const [saving, setSaving] = useState(false)

  if (open !== prevOpen) {
    setPrevOpen(open)
    if (open) {
      setGoal(String(dailyGoalMinutes))
      setMinimum(String(dailyMinimumMinutes))
    }
  }

  // The Animate UI dialog's focus trap doesn't advance on Tab (confirmed:
  // clicking each field works fine, only keyboard Tab gets stuck on the
  // first element) — cycle focus ourselves among the dialog's actual
  // interactive elements rather than patch the vendored component.
  const handleContentKeyDown = (e) => {
    if (e.key !== "Tab") return
    const focusable = Array.from(
      e.currentTarget.querySelectorAll('input, button:not([data-slot="dialog-close"])')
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
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <button
          aria-label="Settings"
          className="p-2 rounded-lg border border-ts-border text-ts-text-muted hover:text-ts-text-primary hover:border-ts-border-strong transition-colors"
        >
          <Settings size={16} />
        </button>
      </DialogTrigger>
      <DialogContent onKeyDown={handleContentKeyDown} className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Settings</DialogTitle>
          <DialogDescription>Set your daily study targets.</DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-4 items-center">
          <label className="flex flex-col items-center gap-1.5">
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
          <label className="flex flex-col items-center gap-1.5">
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

        <DialogFooter className="sm:justify-center">
          <button
            onClick={() => setOpen(false)}
            className="text-[13px] font-medium px-3.5 py-[7px] rounded-lg border border-ts-border text-ts-text-secondary hover:text-ts-text-primary hover:border-ts-border-strong transition-colors"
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
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export default SettingsDialog
