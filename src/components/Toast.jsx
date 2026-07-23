import { useEffect, useRef } from "react"
import { AnimatePresence, motion } from "motion/react"
import { CheckCircle2, AlertCircle } from "lucide-react"

// Simple auto-dismissing toast. Parent owns `message` (null = hidden) and
// just needs to clear it via onDismiss when the timer fires — no need to
// track visibility separately. `variant` only changes the icon/color, not
// the layout — this is still the one shared toast, not two components.
const Toast = ({ message, variant = "success", onDismiss }) => {
  // Dashboard passes a new inline onDismiss on every render (it re-renders
  // every ~5s from its own polling), so depending on it directly would
  // restart this timer before it ever fires. Reading the latest callback
  // through a ref lets the effect depend on `message` alone.
  const onDismissRef = useRef(onDismiss)
  useEffect(() => {
    onDismissRef.current = onDismiss
  })

  useEffect(() => {
    if (!message) return
    const timer = setTimeout(() => onDismissRef.current(), 3000)
    return () => clearTimeout(timer)
  }, [message])

  return (
    <div className="fixed top-6 left-1/2 -translate-x-1/2 z-50 pointer-events-none">
      <AnimatePresence>
        {message ? (
          <motion.div
            role={variant === "error" ? "alert" : "status"}
            aria-live={variant === "error" ? "assertive" : "polite"}
            aria-atomic="true"
            initial={{ opacity: 0, y: -16, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.95 }}
            transition={{ duration: 0.2 }}
            className="flex items-center gap-2 bg-ts-surface border border-ts-border rounded-xl px-4 py-3 shadow-lg text-sm text-ts-text-primary"
          >
            {variant === "error" ? (
              <AlertCircle size={16} className="text-red-400 shrink-0" />
            ) : (
              <CheckCircle2 size={16} className="text-ts-success shrink-0" />
            )}
            {message}
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  )
}

export default Toast
