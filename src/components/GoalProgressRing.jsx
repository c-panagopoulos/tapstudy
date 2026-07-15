import { RadialBarChart, RadialBar, PolarAngleAxis } from 'recharts'
import NumberFlow from '@number-flow/react'
import { IconTargetArrow } from './icons'

// Three stages instead of a caption line: red below today's minimum, amber
// once the minimum's cleared but the full goal isn't there yet, and the
// app's own accent orange once the goal itself is hit. Green is deliberately
// never used here — it's reserved for the live-session indicator elsewhere,
// so reusing it here would blur that meaning.
const RING_BELOW_MINIMUM = '#d9695f'
const RING_ABOVE_MINIMUM = '#e8c15f'

const GoalProgressRing = ({ current, goal, metMinimum }) => {
  const pct = goal > 0 ? Math.min(current / goal, 1) * 100 : 0
  const goalReached = goal > 0 && current >= goal
  const ringColor = goalReached
    ? 'var(--color-ts-accent)'
    : metMinimum
      ? RING_ABOVE_MINIMUM
      : RING_BELOW_MINIMUM
  const data = [{ value: pct, fill: ringColor }]

  return (
    <div className="h-full bg-ts-surface border border-ts-border rounded-[10px] p-3.5 flex flex-col transition-transform duration-300 hover:-translate-y-1">
      <div className="flex items-center justify-between mb-1.5">
        <span className="text-[12px] text-ts-text-muted">Daily goal</span>
        <IconTargetArrow style={{ color: ringColor }} size={14} />
      </div>
      <div className="flex-1 flex flex-col items-center justify-center text-center">
        <div className="relative shrink-0" style={{ width: 104, height: 104 }}>
          <RadialBarChart
            width={104}
            height={104}
            cx="50%"
            cy="50%"
            innerRadius="70%"
            outerRadius="100%"
            barSize={12}
            data={data}
            startAngle={90}
            endAngle={-270}
          >
            <PolarAngleAxis type="number" domain={[0, 100]} tick={false} />
            <RadialBar dataKey="value" background={{ fill: 'var(--color-ts-border-strong)' }} cornerRadius={12} />
          </RadialBarChart>
          <div className="absolute inset-0 flex items-center justify-center">
            <span className="text-base font-medium text-ts-text-primary">
              <NumberFlow value={Math.round(pct)} suffix="%" />
            </span>
          </div>
        </div>
      </div>
    </div>
  )
}

export default GoalProgressRing
