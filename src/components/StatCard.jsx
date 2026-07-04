const StatCard = ({ label, value, sublabel, icon: Icon, accent = false }) => (
  <div className="h-full bg-ts-surface border border-ts-border rounded-[10px] p-3 flex flex-col transition-transform duration-300 hover:-translate-y-1">
    <div className="flex items-center justify-between mb-2">
      <span className="text-[12px] text-ts-text-muted">{label}</span>
      <Icon className={accent ? "text-ts-accent" : "text-ts-text-faint"} size={14} />
    </div>
    <div className="flex-1 flex flex-col justify-center">
      <p className="text-2xl font-medium text-ts-text-primary">{value}</p>
      <p className="text-[11px] text-ts-text-faint mt-1">{sublabel}</p>
    </div>
  </div>
)

export default StatCard
