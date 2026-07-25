import { BarChart, Bar, Cell, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts'

const formatDate = (dateStr) => {
  const date = new Date(dateStr)
  return date.toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', timeZone: 'UTC' })
}

const formatTooltipDate = (dateStr) => {
  const date = new Date(dateStr)
  return date.toLocaleDateString('en-GB', { weekday: 'short', day: '2-digit', month: '2-digit', timeZone: 'UTC' })
}

const NICE_HOUR_STEPS = [0.5, 1, 2, 5, 10, 20, 50, 100]
const buildHourTicks = (maxHours) => {
  const targetStep = maxHours / 5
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

const SimpleBarChart = ({ data: rawData, height = 220, ...rest }) => {
  const data = rawData.map(entry => ({
    ...entry,
    total_hours: Math.round((Number(entry.total_minutes) / 60) * 100) / 100
  }))
  const hourTicks = buildHourTicks(Math.max(0, ...data.map((d) => d.total_hours)))

  return (
    <div {...rest}>
      <ResponsiveContainer width="100%" height={height}>
        <BarChart data={data} margin={{ top: 5, right: 0, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--color-ts-border)" />
          <XAxis
            dataKey="day"
            tickFormatter={formatDate}
            interval="preserveStartEnd"
            stroke="var(--color-ts-border-strong)"
            tick={{ fill: 'var(--color-ts-text-faint)', fontSize: 11.5 }}
          />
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
