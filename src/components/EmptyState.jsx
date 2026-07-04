import TapRippleLogo from "./TapRippleLogo"

const EmptyState = ({ title, message, className = "" }) => (
  <div className={`flex-1 min-h-[180px] flex flex-col items-center justify-center text-center gap-3 ${className}`}>
    <TapRippleLogo status="idle" size={26} />
    <div>
      <p className="text-sm text-ts-text-secondary">{title}</p>
      <p className="text-xs text-ts-text-faint mt-1 max-w-[240px] mx-auto">{message}</p>
    </div>
  </div>
)

export default EmptyState
