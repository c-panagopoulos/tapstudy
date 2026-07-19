// A hairline that fades out at both ends instead of a flat solid-color
// rule — used wherever a plain border-t/border-b/divide-y previously drew
// a full-width line (AI Insights, the session list, the footer).
// `strong` picks ts-border-strong instead of ts-border: a line sitting on
// a ts-surface card needs the stronger token to actually be visible there
// (same contrast issue the Cancel button and insight separators hit
// earlier), while one on the page background can afford the fainter one.
//
// Built as an explicit 4-stop gradient (not Tailwind's from/via/to, which
// only gives 3 stops) — a 3-stop gradient peaks at a single point in the
// middle, so almost the entire line is partway through fading and it never
// reads as solid anywhere. A flat full-color plateau from 15%-85%, fading
// only in the outer edges, actually looks like a line with fading ends
// instead of a faint smudge.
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
