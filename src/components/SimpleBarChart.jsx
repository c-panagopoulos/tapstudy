import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts'

const formatDate = (dateStr) => {
  const date = new Date(dateStr)
  return date.toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', timeZone: 'UTC' })
}

const SimpleBarChart = (props) => {
  const data = props.data.map(entry => ({
    ...entry,
    total_hours: Math.round((Number(entry.total_minutes) / 60) * 100) / 100
  }))

  return (
    <ResponsiveContainer width="100%" height={300}>
      <BarChart data={data} margin={{ top: 5, right: 0, left: 0, bottom: 5 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#263248" />
        <XAxis dataKey="day" tickFormatter={formatDate} stroke="#94a3b8" tick={{ fill: '#94a3b8', fontSize: 12 }} />
        <YAxis stroke="#94a3b8" tick={{ fill: '#94a3b8', fontSize: 12 }} label={{ value: 'Hours', angle: -90, position: 'insideLeft', fill: '#94a3b8' }} />
        <Tooltip
          labelFormatter={formatDate}
          cursor={{ fill: 'rgba(59, 130, 246, 0.08)' }}
          contentStyle={{ background: '#131c2e', border: '1px solid #263248', borderRadius: 8, color: '#e6ebf5' }}
          labelStyle={{ color: '#94a3b8' }}
        />
        <Legend wrapperStyle={{ color: '#94a3b8', fontSize: 12 }} />
        <Bar dataKey="total_hours" name="Hours studied" fill="#3b82f6" radius={[10, 10, 0, 0]} />
      </BarChart>
    </ResponsiveContainer>
  )
}

export default SimpleBarChart
