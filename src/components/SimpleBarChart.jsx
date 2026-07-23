import { BarChart, Bar, Cell, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts'

const formatDate = (dateStr) => {
  const date = new Date(dateStr)
  return date.toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', timeZone: 'UTC' })
}

// Separate from formatDate on purpose - that one also drives the XAxis
// ticks, where "preserveStartEnd" already fights to avoid overlapping
// labels on narrow screens/wide ranges (30D/90D). Adding the weekday there
// would make that crowding worse for no benefit; the tooltip only ever
// shows one label at a time, so it can afford to be longer.
const formatTooltipDate = (dateStr) => {
  const date = new Date(dateStr)
  return date.toLocaleDateString('en-GB', { weekday: 'short', day: '2-digit', month: '2-digit', timeZone: 'UTC' })
}

// Recharts' own auto ticks divide whatever the max happens to be into N
// even steps — for a max like 2.2h that's 0, 0.6, 1.2, 1.8, 2.4, numbers
// nobody actually thinks in. Stepping through a fixed list of "nice"
// human increments (half an hour, then whole hours, then bigger once the
// range grows) and rounding the top up to a multiple of that step instead
// always lands on round numbers, whatever the current max is.
const NICE_HOUR_STEPS = [0.5, 1, 2, 5, 10, 20, 50, 100]
const buildHourTicks = (maxHours) => {
  const targetStep = maxHours / 5 // aim for ~5 ticks on the axis
  const step = NICE_HOUR_STEPS.find((s) => s >= targetStep) || NICE_HOUR_STEPS[NICE_HOUR_STEPS.length - 1]
  const top = Math.ceil((maxHours || step) / step) * step
  const ticks = []
  for (let t = 0; t <= top + 1e-9; t += step) ticks.push(Math.round(t / step) * step)
  return ticks
}

const ChartTooltip = ({ active, payload, label }) => {
  if (!active || !payload?.length) return null
  return (
    <div
      style={{
        background: 'var(--color-ts-surface)',
        border: '0.5px solid var(--color-ts-border-strong)',
        borderRadius: 8,
        padding: '8px 12px',
        fontSize: 12
      }}
    >
      <p style={{ color: 'var(--color-ts-text-muted)', margin: 0, marginBottom: 4 }}>
        {formatTooltipDate(label)}
      </p>
      <p style={{ color: 'var(--color-ts-text-primary)', margin: 0 }}>
        Hours studied: <span style={{ color: 'var(--color-ts-accent)' }}>{payload[0].value.toFixed(1)}</span>
      </p>
    </div>
  )
}

const SimpleBarChart = ({ data: rawData, ...rest }) => {
  const data = rawData.map(entry => ({
    ...entry,
    total_hours: Math.round((Number(entry.total_minutes) / 60) * 100) / 100
  }))
  const hourTicks = buildHourTicks(Math.max(0, ...data.map((d) => d.total_hours)))

  return (
    // Recharts' ResponsiveContainer only accepts a fixed prop set (width,
    // height, id, className, ...) and silently drops anything else — it
    // does NOT forward arbitrary props like aria-describedby to its DOM
    // node. Wrapping it in a plain div we fully control is the only
    // reliable way to attach that (confirmed missing via DevTools
    // Accessibility panel before this fix).
    <div {...rest}>
      <ResponsiveContainer width="100%" height={220}>
        <BarChart data={data} margin={{ top: 5, right: 0, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--color-ts-border)" />
          <XAxis
            dataKey="day"
            tickFormatter={formatDate}
            // "preserveStartEnd" measures actual rendered label widths
            // against the real container width and skips whatever would
            // overlap — unlike a fixed interval computed from data.length
            // alone, this stays correct on any screen width (a 30D/90D
            // view crammed into a narrow phone needs to drop far more
            // labels than the same range on a desktop-width chart).
            interval="preserveStartEnd"
            stroke="var(--color-ts-border-strong)"
            tick={{ fill: 'var(--color-ts-text-faint)', fontSize: 11.5 }}
          />
          {/* No axis label — a rotated "Hours" ate a fixed chunk of width
              regardless of screen size, squeezing the actual plot area
              hardest on narrow phones. The card title ("Study time per
              day") plus the tooltip's "Hours studied: X" on hover already
              cover the unit without permanently spending width on it. */}
          <YAxis
            width={28}
            domain={[0, hourTicks[hourTicks.length - 1]]}
            ticks={hourTicks}
            stroke="var(--color-ts-border-strong)"
            tick={{ fill: 'var(--color-ts-text-faint)', fontSize: 11.5 }}
          />
          <Tooltip
            cursor={{ fill: 'rgba(232, 147, 95, 0.08)' }}
            content={<ChartTooltip />}
          />
          <Bar dataKey="total_hours" name="Hours studied" fill="var(--color-ts-accent)" radius={[9, 9, 0, 0]}>
            {data.map((entry, index) => (
              <Cell key={entry.day} fillOpacity={index === data.length - 1 ? 1 : 0.85} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}

export default SimpleBarChart
