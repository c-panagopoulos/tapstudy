import { Routes, Route } from "react-router-dom"
import Dashboard from "./components/Dashboard"
import Scan from "./components/Scan"

const App = () => {
  return (
    <Routes>
      <Route path="/" element={<Dashboard />} />
      <Route path="/scan" element={<Scan />} />
    </Routes>
  )
}

export default App
