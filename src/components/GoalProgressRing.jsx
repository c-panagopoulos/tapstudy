import { RadialBarChart, RadialBar, PolarAngleAxis } from 'recharts'
import NumberFlow from '@number-flow/react'
import { IconTargetArrow } from './icons'

const GoalProgressRing = ({ current, goal, label }) => {
  const pct = goal > 0 ? Math.min(current / goal, 1) * 100 : 0
  const data = [{ value: pct, fill: 'var(--color-ts-accent)' }]

  return (
    <div className="h-full bg-ts-surface border border-ts-border rounded-[10px] p-[14px] flex flex-col transition-transform duration-300 hover:-translate-y-1">
      <div className="flex items-center justify-between mb-4">
        <span className="text-[12px] text-ts-text-muted">Daily goal</span>
        <IconTargetArrow className="text-ts-accent" size={14} />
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
            <RadialBar dataKey="value" background={{ fill: 'var(--color-ts-border-strong)' }} cornerRadius={10} />
          </RadialBarChart>
          <div className="absolute inset-0 flex items-center justify-center">
            <span className="text-sm font-medium text-ts-text-primary">
              <NumberFlow value={Math.round(pct)} suffix="%" />
            </span>
          </div>
        </div>
        <p className="text-[11px] text-ts-text-faint mt-2 whitespace-nowrap">{label}</p>
      </div>
    </div>
  )
}

export default GoalProgressRing
