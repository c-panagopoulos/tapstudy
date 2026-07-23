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
  // Compare the rounded value, not the raw one — current/goal are minute
  // floats (a live session's elapsed time included), so raw current can sit
  // just under goal (e.g. 119.67/120) while the rounded, displayed percent
  // already reads "100%". Comparing raw values there left the ring amber
  // under a label that says the goal is met.
  const roundedPct = Math.round(pct)
  const goalReached = goal > 0 && roundedPct >= 100
  const ringColor = goalReached
    ? 'var(--color-ts-accent)'
    : metMinimum
      ? RING_ABOVE_MINIMUM
      : RING_BELOW_MINIMUM
  const data = [{ value: pct, fill: ringColor }]

  return (
    <div className="h-full bg-ts-surface border border-ts-border rounded-[10px] p-3.5 flex flex-col transition-transform duration-300 hover:-translate-y-1">
      <div className="flex items-center justify-between mb-1">
        <span className="text-[12px] text-ts-text-muted">Daily goal</span>
        <IconTargetArrow style={{ color: ringColor }} size={14} />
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
            {/* Rounded corners on a true 360° arc leave a visible seam where
                the start and end caps meet (top of the ring) instead of a
                closed circle — squared off once the goal is reached, where
                the ring is a full circle, and rounded only for partial fill. */}
            <RadialBar dataKey="value" background={{ fill: 'var(--color-ts-border-strong)' }} cornerRadius={goalReached ? 0 : 9} />
          </RadialBarChart>
          <div className="absolute inset-0 flex items-center justify-center">
            <span className="text-base font-medium text-ts-text-primary">
              <NumberFlow value={roundedPct} suffix="%" />
            </span>
          </div>
        </div>
      </div>
    </div>
  )
}

export default GoalProgressRing
