import { useEffect } from "react";

export default function TapRippleLogo({
  status = "idle",
  size = 32,
  accent = "#e8935f",
  onCollapseEnd,
}) {
  useEffect(() => {
    if (status !== "collapsing") return;
    const t = setTimeout(() => onCollapseEnd?.(), 700);
    return () => clearTimeout(t);
  }, [status, onCollapseEnd]);

  return (
    <div
      className={`tap-ripple tap-ripple--${status}`}
      style={{ width: size, height: size, "--accent": accent }}
      role="img"
      aria-label={
        status === "live"
          ? "Study session in progress"
          : "tapstudy"
      }
    >
      <span className="tap-ripple__ring tap-ripple__ring--outer" />
      <span className="tap-ripple__ring tap-ripple__ring--inner" />
      <span className="tap-ripple__dot" />

      <style>{`
        .tap-ripple {
          position: relative;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          flex-shrink: 0;
        }

        .tap-ripple__dot {
          width: 25%;
          height: 25%;
          border-radius: 50%;
          background: var(--accent);
          z-index: 2;
          transition: transform 0.3s ease;
        }

        .tap-ripple__ring {
          position: absolute;
          top: 50%;
          left: 50%;
          border-radius: 50%;
          border: 1.5px solid var(--accent);
          transform: translate(-50%, -50%);
          opacity: 0;
        }

        .tap-ripple__ring--inner {
          width: 56%;
          height: 56%;
        }

        .tap-ripple__ring--outer {
          width: 88%;
          height: 88%;
        }

        .tap-ripple--idle .tap-ripple__ring--inner {
          opacity: 0.55;
        }
        .tap-ripple--idle .tap-ripple__ring--outer {
          opacity: 0.28;
        }

        .tap-ripple--live .tap-ripple__ring--inner {
          animation: tap-ripple-expand 1.8s ease-out infinite;
        }
        .tap-ripple--live .tap-ripple__ring--outer {
          animation: tap-ripple-expand 1.8s ease-out infinite;
          animation-delay: 0.5s;
        }
        .tap-ripple--live .tap-ripple__dot {
          animation: tap-ripple-pulse 1.8s ease-in-out infinite;
        }
        .tap-ripple--live {
          animation: tap-ripple-glow 1.8s ease-in-out infinite;
        }

        .tap-ripple--collapsing .tap-ripple__ring--inner,
        .tap-ripple--collapsing .tap-ripple__ring--outer {
          animation: tap-ripple-collapse 0.7s ease-out forwards;
        }
        .tap-ripple--collapsing .tap-ripple__dot {
          animation: tap-ripple-dot-settle 0.7s ease-out forwards;
        }

        @keyframes tap-ripple-expand {
          0% {
            width: 25%;
            height: 25%;
            opacity: 0.7;
          }
          100% {
            width: 88%;
            height: 88%;
            opacity: 0;
          }
        }

        @keyframes tap-ripple-pulse {
          0%, 100% { transform: scale(1); }
          50% { transform: scale(1.15); }
        }

        @keyframes tap-ripple-glow {
          0%, 100% { filter: drop-shadow(0 0 2px var(--accent)); }
          50% { filter: drop-shadow(0 0 9px var(--accent)); }
        }

        @keyframes tap-ripple-collapse {
          0% {
            width: 25%;
            height: 25%;
            opacity: 0.9;
          }
          60% {
            width: 88%;
            height: 88%;
            opacity: 0.4;
          }
          100% {
            width: 56%;
            height: 56%;
            opacity: 0.28;
          }
        }

        @keyframes tap-ripple-dot-settle {
          0%, 60% { transform: scale(1.2); }
          100% { transform: scale(1); }
        }

        @media (prefers-reduced-motion: reduce) {
          .tap-ripple__ring,
          .tap-ripple__dot,
          .tap-ripple--live {
            animation: none !important;
          }
          .tap-ripple--idle .tap-ripple__ring--inner { opacity: 0.55; }
          .tap-ripple--idle .tap-ripple__ring--outer { opacity: 0.28; }
        }
      `}</style>
    </div>
  );
}
