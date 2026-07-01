const StatCard = ({ label, value, sublabel, icon, iconClass }) => (
  <div className="glow-card h-full bg-slate-900/60 backdrop-blur-xl rounded-2xl p-5 flex flex-col transition-transform duration-300 hover:-translate-y-1">
    <div className="flex items-center justify-between mb-4">
      <span className="text-sm text-slate-400">{label}</span>
      <span className={`w-8 h-8 rounded-lg flex items-center justify-center text-sm ${iconClass}`}>
        {icon}
      </span>
    </div>
    <div className="mt-auto">
      <p className="text-2xl font-bold text-slate-100">{value}</p>
      <p className="text-xs text-slate-500 mt-1">{sublabel}</p>
    </div>
  </div>
)

export default StatCard
