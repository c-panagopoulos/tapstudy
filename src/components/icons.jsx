const base = {
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.75,
  strokeLinecap: "round",
  strokeLinejoin: "round",
}

export const IconTargetArrow = ({ className, size = 14 }) => (
  <svg className={className} width={size} height={size} {...base}>
    <circle cx="10" cy="14" r="7.5" />
    <circle cx="10" cy="14" r="3.5" />
    <path d="M10 14l9.5-9.5" />
    <path d="M15 4h5v5" />
  </svg>
)

export const IconClock = ({ className, size = 14 }) => (
  <svg className={className} width={size} height={size} {...base}>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M12 7.5v4.5l3 2" />
  </svg>
)

export const IconCalendarWeek = ({ className, size = 14 }) => (
  <svg className={className} width={size} height={size} {...base}>
    <rect x="3.5" y="4.5" width="17" height="16" rx="2" />
    <path d="M3.5 9.5h17" />
    <path d="M8 3v3M16 3v3" />
    <path d="M7 14h10" />
  </svg>
)

export const IconChartLine = ({ className, size = 14 }) => (
  <svg className={className} width={size} height={size} {...base}>
    <path d="M4 19V5" />
    <path d="M4 19h16" />
    <path d="M4 15.5l4.5-4.5 3.5 3.5 7-7" />
  </svg>
)

export const IconFlame = ({ className, size = 14 }) => (
  <svg className={className} width={size} height={size} {...base}>
    <path d="M12 3c1 3-2 4.2-2 7.2a3 3 0 0 0 6 0c0-1-.4-2-.9-2.6 1.5.6 2.9 2.6 2.9 5.6a6 6 0 0 1-12 0c0-4.2 2-5.3 2-7.2 0-1.4.4-2.4 1-3z" />
  </svg>
)
