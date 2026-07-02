import NumberFlow from '@number-flow/react'

const AnimatedDuration = ({ minutes, className }) => {
  const totalMinutes = Math.round(minutes)
  const h = Math.floor(totalMinutes / 60)
  const m = totalMinutes % 60
  return (
    <span className={className}>
      {h > 0 && <NumberFlow value={h} suffix="h " />}
      <NumberFlow value={m} suffix="m" />
    </span>
  )
}

export default AnimatedDuration
