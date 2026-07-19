// A hairline that fades out at both ends instead of a flat solid-color
// rule — used wherever a plain border-t/border-b/divide-y previously drew
// a full-width line (AI Insights, the session list, the footer).
// `strong` picks ts-border-strong instead of ts-border: a line sitting on
// a ts-surface card needs the stronger token to actually be visible there
// (same contrast issue the Cancel button and insight separators hit
// earlier), while one on the page background can afford the fainter one.
// Both class names are written out in full (not built from a template
// string) because Tailwind's scanner needs the literal class text present
// somewhere in the source to generate it.
const FadeDivider = ({ strong = false, className = "" }) => (
  <div
    className={`h-px shrink-0 bg-gradient-to-r from-transparent to-transparent ${
      strong ? "via-ts-border-strong" : "via-ts-border"
    } ${className}`}
  />
)

export default FadeDivider
