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
import { Button } from "./ui/button"

// Local edit buffer only re-syncs from props when the dialog opens, so
// re-opening after a cancel always starts from the last saved values
// instead of whatever was typed (but not saved) last time it was open.
const SettingsDialog = ({ dailyGoalMinutes, dailyMinimumMinutes, onSaved }) => {
  const [open, setOpen] = useState(false)
  const [prevOpen, setPrevOpen] = useState(open)
  const [goal, setGoal] = useState(dailyGoalMinutes)
  const [minimum, setMinimum] = useState(dailyMinimumMinutes)
  const [saving, setSaving] = useState(false)

  if (open !== prevOpen) {
    setPrevOpen(open)
    if (open) {
      setGoal(dailyGoalMinutes)
      setMinimum(dailyMinimumMinutes)
    }
  }

  const handleSave = async () => {
    setSaving(true)
    try {
      const res = await fetch('/api/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dailyGoalMinutes: goal, dailyMinimumMinutes: minimum }),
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
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Settings</DialogTitle>
          <DialogDescription>
            Set your daily study targets. Saved immediately, no restart needed.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-4">
          <label className="flex flex-col gap-1.5">
            <span className="text-sm text-ts-text-secondary">Daily goal (minutes)</span>
            <input
              type="number"
              min="0"
              value={goal}
              onChange={(e) => setGoal(Number(e.target.value))}
              className="w-24 bg-ts-bg border border-ts-border rounded-lg px-3 py-2 text-sm text-ts-text-primary focus:outline-none focus:border-ts-accent [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
            />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-sm text-ts-text-secondary">Daily minimum (minutes)</span>
            <input
              type="number"
              min="0"
              value={minimum}
              onChange={(e) => setMinimum(Number(e.target.value))}
              className="w-24 bg-ts-bg border border-ts-border rounded-lg px-3 py-2 text-sm text-ts-text-primary focus:outline-none focus:border-ts-accent [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
            />
          </label>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
          <Button onClick={handleSave} disabled={saving}>
            {saving ? "Saving…" : "Save changes"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export default SettingsDialog
