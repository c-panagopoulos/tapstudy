import { useState, useEffect } from "react"

// Matches the exact breakpoint where Dashboard's 3-column grid collapses to
// one stacked column (`xl:grid-cols-[...]`, Tailwind's default xl = 1280px)
// — "mobile layout" here means "stacked", not a device-type guess.
const QUERY = "(max-width: 1279px)"

export const useIsMobileLayout = () => {
  const [isMobileLayout, setIsMobileLayout] = useState(
    () => typeof window !== "undefined" && window.matchMedia(QUERY).matches
  )

  useEffect(() => {
    const mql = window.matchMedia(QUERY)
    const handleChange = (e) => setIsMobileLayout(e.matches)
    mql.addEventListener("change", handleChange)
    return () => mql.removeEventListener("change", handleChange)
  }, [])

  return isMobileLayout
}
