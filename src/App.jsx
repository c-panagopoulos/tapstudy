import { lazy, Suspense } from "react"
import { Routes, Route } from "react-router-dom"

// /scan is what an NFC tap actually opens — a tiny page (checkmark
// animation, one fetch) that has no business pulling in Dashboard's whole
// bundle (Recharts, Framer Motion, animate-ui, ldrs...) just to render it.
// Lazy-loading both means each route only downloads its own chunk.
const Dashboard = lazy(() => import("./components/Dashboard"))
const Scan = lazy(() => import("./components/Scan"))

const App = () => {
  return (
    // bg-ts-bg (not the default white) so the gap before a chunk finishes
    // downloading doesn't flash white against the rest of the dark UI.
    <Suspense fallback={<div className="min-h-screen bg-ts-bg" />}>
      <Routes>
        <Route path="/" element={<Dashboard />} />
        <Route path="/scan" element={<Scan />} />
      </Routes>
    </Suspense>
  )
}

export default App
