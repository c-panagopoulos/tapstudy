import { useRef } from "react"
import { useInView } from "motion/react"

// `whileInView` doesn't reliably win over animation state inherited from an
// ancestor's own `animate` prop — Dashboard's page-level wrapper sets
// `animate="visible"` and that propagates straight through every nested
// `variants`-only child regardless of a deeper child's own `whileInView`,
// which is why cards using it still appeared instantly on mobile instead
// of on scroll. An explicit local `animate` string (even one resolving to
// the same "visible" variant name) does take precedence over inherited
// context, while still correctly propagating this component's own
// resolved state down to any of *its* children that rely on inheritance
// (e.g. the stat card row's own staggered children) — so this computes
// that string from a real scroll-linked `useInView` result instead.
export const useScrollReveal = () => {
  const ref = useRef(null)
  const inView = useInView(ref, { once: true, amount: 0.2 })
  return { ref, initial: "hidden", animate: inView ? "visible" : "hidden" }
}
