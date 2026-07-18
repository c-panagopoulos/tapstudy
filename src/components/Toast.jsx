import { useEffect } from "react"
import { AnimatePresence, motion } from "motion/react"
import { CheckCircle2 } from "lucide-react"

// Simple auto-dismissing success toast. Parent owns `message` (null = hidden)
// and just needs to clear it via onDismiss when the timer fires — no need
// to track visibility separately.
const Toast = ({ message, onDismiss }) => {
  useEffect(() => {
    if (!message) return
    const timer = setTimeout(onDismiss, 3000)
    return () => clearTimeout(timer)
  }, [message, onDismiss])

  return (
    <div className="fixed top-6 left-1/2 -translate-x-1/2 z-50 pointer-events-none">
      <AnimatePresence>
        {message ? (
          <motion.div
            initial={{ opacity: 0, y: -16, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.95 }}
            transition={{ duration: 0.2 }}
            className="flex items-center gap-2 bg-ts-surface border border-ts-border rounded-xl px-4 py-3 shadow-lg text-sm text-ts-text-primary"
          >
            <CheckCircle2 size={16} className="text-ts-success shrink-0" />
            {message}
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  )
}

export default Toast
