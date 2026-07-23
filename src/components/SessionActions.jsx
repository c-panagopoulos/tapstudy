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
import { Button } from "./animate-ui/components/buttons/button"

// datetime-local inputs need "YYYY-MM-DDTHH:mm" in the browser's local time
// (no timezone suffix) — using the Date object's local getters here, not
// toISOString (which is UTC), keeps this showing the same wall-clock time
// the rest of the dashboard already displays for this session.
const toLocalInputValue = (isoString) => {
  const d = new Date(isoString)
  const pad = (n) => String(n).padStart(2, "0")
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

// One component owns both dialogs (edit + delete-confirm) for a single
// session row, plus the hover-reveal trigger icons — kept together since
// they share the same session prop and refresh callback.
const SessionActions = ({ session, onChanged }) => {
  const [editOpen, setEditOpen] = useState(false)
  const [prevEditOpen, setPrevEditOpen] = useState(editOpen)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [prevDeleteOpen, setPrevDeleteOpen] = useState(deleteOpen)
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

  if (deleteOpen !== prevDeleteOpen) {
    setPrevDeleteOpen(deleteOpen)
    if (deleteOpen) setError(null)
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
      // Rate-limit (and other non-JSON) error responses don't have a JSON
      // body — parsing one before checking res.ok would throw a raw
      // SyntaxError and surface its cryptic text as the error message.
      if (!res.ok) {
        throw new Error(res.status === 429 ? "Too many requests - try again in a moment" : "save failed")
      }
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
    setError(null)
    try {
      const res = await fetch(`/api/sessions/${session.id}`, { method: "DELETE" })
      if (!res.ok) {
        throw new Error(res.status === 429 ? "Too many requests - try again in a moment" : "delete failed")
      }
      setDeleteOpen(false)
      onChanged()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex items-center gap-0.5 md:hidden md:group-hover:flex">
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
            <label className="flex flex-col items-center gap-1.5">
              <span className="text-sm text-ts-text-secondary">Start time</span>
              <input
                type="datetime-local"
                // en (no region) reads as US-style m/d/y in Chrome's native
                // picker — en-GB gets d/m/y without changing the page lang.
                lang="en-GB"
                value={start}
                onChange={(e) => setStart(e.target.value)}
                className="bg-ts-bg border border-ts-border rounded-lg px-3 py-2 text-sm text-ts-text-primary focus:outline-none focus:border-ts-accent"
              />
            </label>
            <label className="flex flex-col items-center gap-1.5">
              <span className="text-sm text-ts-text-secondary">End time</span>
              <input
                type="datetime-local"
                lang="en-GB"
                value={end}
                onChange={(e) => setEnd(e.target.value)}
                className="bg-ts-bg border border-ts-border rounded-lg px-3 py-2 text-sm text-ts-text-primary focus:outline-none focus:border-ts-accent"
              />
            </label>
            {error ? <p className="text-sm text-red-400">{error}</p> : null}
          </div>

          {/* DialogFooter defaults to flex-col-reverse below sm — full-
              width stacked buttons on any phone, since a button's own
              width is just its content otherwise. flex-row forces side by
              side at every size, and flex-1 on each button splits the
              footer evenly so they're the same width as each other
              instead of "Cancel" being narrower than "Save changes". */}
          <DialogFooter className="flex-row justify-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setEditOpen(false)}
              className="flex-1 bg-transparent border-ts-border-strong"
            >
              Cancel
            </Button>
            <Button size="sm" onClick={handleSave} disabled={busy} className="flex-1">
              {busy ? "Saving…" : "Save changes"}
            </Button>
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
        <DialogContent className="sm:max-w-xs py-8">
          <DialogHeader>
            <DialogTitle>Delete this session?</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-ts-text-secondary text-center py-2">This can't be undone.</p>
          {error ? <p className="text-sm text-red-400 text-center">{error}</p> : null}
          <DialogFooter className="flex-row justify-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setDeleteOpen(false)}
              className="flex-1 bg-transparent border-ts-border-strong"
            >
              Cancel
            </Button>
            <Button variant="destructive" size="sm" onClick={handleDelete} disabled={busy} className="flex-1">
              {busy ? "Deleting…" : "Delete"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

export default SessionActions
