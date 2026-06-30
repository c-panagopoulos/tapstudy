import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts'

const formatDate = (dateStr) => {
  const date = new Date(dateStr)
  return date.toLocaleDateString('el-GR', { day: '2-digit', month: '2-digit' })
}

const SimpleBarChart = (props) => {
  return (
    <ResponsiveContainer width="100%" height={300}>
      <BarChart data={props.data} margin={{ top: 5, right: 0, left: 0, bottom: 5 }}>
        <CartesianGrid strokeDasharray="3 3" />
        <XAxis dataKey="day" tickFormatter={formatDate} />
        <YAxis label={{ value: 'Λεπτά', angle: -90, position: 'insideLeft' }} />
        <Tooltip labelFormatter={formatDate} />
        <Legend />
        <Bar dataKey="total_minutes" name="Λεπτά διαβάσματος" fill="#8884d8" radius={[10, 10, 0, 0]} />
      </BarChart>
    </ResponsiveContainer>
  )
}

export default SimpleBarChart