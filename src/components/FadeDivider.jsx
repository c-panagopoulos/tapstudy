const FadeDivider = ({ strong = false, className = "" }) => {
  const color = `var(--color-ts-border${strong ? "-strong" : ""})`
  return (
    <div
      className={`h-px shrink-0 ${className}`}
      style={{ background: `linear-gradient(to right, transparent, ${color} 15%, ${color} 85%, transparent)` }}
    />
  )
}

export default FadeDivider
