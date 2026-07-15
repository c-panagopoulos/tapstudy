import { useState } from "react"
import { Pencil, Trash2 } from "lucide-react"
import {
  Dialog,
  DialogTrigger,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "./animate-ui/components/radix/dialog"

// datetime-local inputs need "YYYY-MM-DDTHH:mm" in the browser's local time
// (no timezone suffix) — using the Date object's local getters here, not
// toISOString (which is UTC), keeps this showing the same wall-clock time
// the rest of the dashboard already displays for this session.
const toLocalInputValue = (isoString) => {
  const d = new Date(isoString)
  const pad = (n) => String(n).padStart(2, "0")
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

const buttonClassName =
  "text-[13px] font-medium px-3.5 py-[7px] rounded-lg transition-colors"

// One component owns both dialogs (edit + delete-confirm) for a single
// session row, plus the hover-reveal trigger icons — kept together since
// they share the same session prop and refresh callback.
const SessionActions = ({ session, onChanged }) => {
  const [editOpen, setEditOpen] = useState(false)
  const [prevEditOpen, setPrevEditOpen] = useState(editOpen)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [start, setStart] = useState(() => toLocalInputValue(session.start_time))
  const [end, setEnd] = useState(() => toLocalInputValue(session.end_time))
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)

  if (editOpen !== prevEditOpen) {
    setPrevEditOpen(editOpen)
    if (editOpen) {
      setStart(toLocalInputValue(session.start_time))
      setEnd(toLocalInputValue(session.end_time))
      setError(null)
    }
  }

  const handleSave = async () => {
    setBusy(true)
    setError(null)
    try {
      const res = await fetch(`/api/sessions/${session.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          start_time: new Date(start).toISOString(),
          end_time: new Date(end).toISOString(),
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || "save failed")
      setEditOpen(false)
      onChanged()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const handleDelete = async () => {
    setBusy(true)
    try {
      await fetch(`/api/sessions/${session.id}`, { method: "DELETE" })
      setDeleteOpen(false)
      onChanged()
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex items-center gap-0.5 opacity-100 md:opacity-0 md:group-hover:opacity-100 transition-opacity">
      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogTrigger asChild>
          <button
            aria-label="Edit session"
            className="p-1.5 rounded-md text-ts-text-faint hover:text-ts-text-primary hover:bg-ts-bg transition-colors"
          >
            <Pencil size={13} />
          </button>
        </DialogTrigger>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Edit session</DialogTitle>
          </DialogHeader>

          <div className="flex flex-col gap-4 items-center">
            <label className="flex flex-col items-center gap-1.5 w-full">
              <span className="text-sm text-ts-text-secondary">Start time</span>
              <input
                type="datetime-local"
                value={start}
                onChange={(e) => setStart(e.target.value)}
                className="w-full bg-ts-bg border border-ts-border rounded-lg px-3 py-2 text-sm text-ts-text-primary focus:outline-none focus:border-ts-accent"
              />
            </label>
            <label className="flex flex-col items-center gap-1.5 w-full">
              <span className="text-sm text-ts-text-secondary">End time</span>
              <input
                type="datetime-local"
                value={end}
                onChange={(e) => setEnd(e.target.value)}
                className="w-full bg-ts-bg border border-ts-border rounded-lg px-3 py-2 text-sm text-ts-text-primary focus:outline-none focus:border-ts-accent"
              />
            </label>
            {error && <p className="text-sm text-red-400">{error}</p>}
          </div>

          <DialogFooter className="sm:justify-center">
            <button
              onClick={() => setEditOpen(false)}
              className={`${buttonClassName} border border-ts-border text-ts-text-secondary hover:text-ts-text-primary hover:border-ts-border-strong`}
            >
              Cancel
            </button>
            <button
              onClick={handleSave}
              disabled={busy}
              className={`${buttonClassName} bg-ts-accent text-ts-accent-text hover:opacity-90 disabled:opacity-50`}
            >
              {busy ? "Saving…" : "Save changes"}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <DialogTrigger asChild>
          <button
            aria-label="Delete session"
            className="p-1.5 rounded-md text-ts-text-faint hover:text-red-400 hover:bg-ts-bg transition-colors"
          >
            <Trash2 size={13} />
          </button>
        </DialogTrigger>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Delete this session?</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-ts-text-secondary text-center">This can't be undone.</p>
          <DialogFooter className="sm:justify-center">
            <button
              onClick={() => setDeleteOpen(false)}
              className={`${buttonClassName} border border-ts-border text-ts-text-secondary hover:text-ts-text-primary hover:border-ts-border-strong`}
            >
              Cancel
            </button>
            <button
              onClick={handleDelete}
              disabled={busy}
              className={`${buttonClassName} bg-red-500/90 text-white hover:opacity-90 disabled:opacity-50`}
            >
              {busy ? "Deleting…" : "Delete"}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

export default SessionActions
