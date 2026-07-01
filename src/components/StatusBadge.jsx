const StatusBadge = ({ active }) => (
  <span
    className={`inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-full ${
      active ? "bg-emerald-400/10 text-emerald-400" : "bg-slate-400/10 text-slate-400"
    }`}
  >
    <span className={`w-1.5 h-1.5 rounded-full ${active ? "bg-emerald-400" : "bg-slate-400"}`} />
    {active ? "In progress" : "Completed"}
  </span>
)

export default StatusBadge
