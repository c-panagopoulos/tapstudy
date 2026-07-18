const base = {
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.75,
  strokeLinecap: "round",
  strokeLinejoin: "round",
}

export const IconTargetArrow = ({ className, style, size = 14 }) => (
  <svg className={className} style={style} width={size} height={size} {...base}>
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

export const IconReact = ({ className, size = 14 }) => (
  <svg className={className} width={size} height={size} {...base}>
    <circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none" />
    <ellipse cx="12" cy="12" rx="9" ry="3.5" />
    <ellipse cx="12" cy="12" rx="9" ry="3.5" transform="rotate(60 12 12)" />
    <ellipse cx="12" cy="12" rx="9" ry="3.5" transform="rotate(120 12 12)" />
  </svg>
)

export const IconServer = ({ className, size = 14 }) => (
  <svg className={className} width={size} height={size} {...base}>
    <rect x="3.5" y="4" width="17" height="6" rx="1.5" />
    <rect x="3.5" y="14" width="17" height="6" rx="1.5" />
    <path d="M7 7h.01" strokeWidth="2.5" />
    <path d="M7 17h.01" strokeWidth="2.5" />
  </svg>
)

export const IconDatabase = ({ className, size = 14 }) => (
  <svg className={className} width={size} height={size} {...base}>
    <ellipse cx="12" cy="6" rx="8" ry="3" />
    <path d="M4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6" />
    <path d="M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3" />
  </svg>
)

export const IconSparkle = ({ className, size = 14 }) => (
  <svg className={className} width={size} height={size} viewBox="0 0 24 24" fill="currentColor">
    <path d="M12 2.5c.7 3.6 2.4 5.3 6 6-3.6.7-5.3 2.4-6 6-.7-3.6-2.4-5.3-6-6 3.6-.7 5.3-2.4 6-6z" />
  </svg>
)

export const IconBulb = ({ className, size = 14 }) => (
  <svg className={className} width={size} height={size} {...base}>
    <path d="M9 18h6" />
    <path d="M10 21h4" />
    <path d="M12 3a6 6 0 0 0-3.5 10.9c.6.4 1 1.1 1 1.9v.2h5v-.2c0-.8.4-1.5 1-1.9A6 6 0 0 0 12 3z" />
  </svg>
)

export const IconHome = ({ className, size = 14 }) => (
  <svg className={className} width={size} height={size} {...base}>
    <path d="M4 11.5 12 4l8 7.5" />
    <path d="M6 9.5V20h12V9.5" />
    <path d="M10 20v-6h4v6" />
  </svg>
)

export const IconContainer = ({ className, size = 14 }) => (
  <svg className={className} width={size} height={size} {...base}>
    <rect x="3.5" y="7.5" width="17" height="12" rx="1.5" />
    <path d="M3.5 12h17" />
    <path d="M8 7.5V4.5h8v3" />
  </svg>
)

export const IconCpu = ({ className, size = 14 }) => (
  <svg className={className} width={size} height={size} {...base}>
    <rect x="7" y="7" width="10" height="10" rx="1.5" />
    <rect x="10" y="10" width="4" height="4" />
    <path d="M7 4v3M12 4v3M17 4v3M7 17v3M12 17v3M17 17v3M4 7h3M4 12h3M4 17h3M17 7h3M17 12h3M17 17h3" />
  </svg>
)
