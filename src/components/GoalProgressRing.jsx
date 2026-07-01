import { RadialBarChart, RadialBar, PolarAngleAxis } from 'recharts'

const GoalProgressRing = ({ current, goal, metMinimum, label }) => {
  const pct = goal > 0 ? Math.min(current / goal, 1) * 100 : 0
  const fillColor = metMinimum ? '#3b82f6' : '#f59e0b'
  const data = [{ value: pct, fill: fillColor }]

  return (
    <div className="glow-card h-full bg-slate-900/60 backdrop-blur-xl rounded-2xl p-5 flex flex-col transition-transform duration-300 hover:-translate-y-1">
      <div className="flex items-center justify-between mb-4">
        <span className="text-sm text-slate-400">Daily goal</span>
        <span className="w-8 h-8 rounded-lg flex items-center justify-center text-sm bg-blue-500/10">
          🎯
        </span>
      </div>
      <div className="flex-1 flex flex-col items-center justify-center text-center">
        <div className="relative shrink-0" style={{ width: 88, height: 88 }}>
          <RadialBarChart
            width={88}
            height={88}
            cx="50%"
            cy="50%"
            innerRadius="70%"
            outerRadius="100%"
            barSize={10}
            data={data}
            startAngle={90}
            endAngle={-270}
          >
            <PolarAngleAxis type="number" domain={[0, 100]} tick={false} />
            <RadialBar dataKey="value" background={{ fill: '#263248' }} cornerRadius={10} />
          </RadialBarChart>
          <div className="absolute inset-0 flex items-center justify-center">
            <span className="text-sm font-bold text-slate-100">{Math.round(pct)}%</span>
          </div>
        </div>
        <p className="text-xs text-slate-500 mt-2 whitespace-nowrap">{label}</p>
      </div>
    </div>
  )
}

export default GoalProgressRing
