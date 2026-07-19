import { useEffect } from "react";

/**
 * TapRippleLogo
 *
 * The TapStudy mark: a center dot with two concentric rings, echoing an
 * NFC tap. Doubles as the app's loading/status indicator.
 *
 * States:
 *  - idle:      rings sit still and faint (default / no active session)
 *  - live:      rings pulse outward on a loop (session in progress)
 *  - collapsing: one-shot ripple that settles back to idle (session just ended)
 *
 * Usage:
 *   <TapRippleLogo status="idle" />
 *   <TapRippleLogo status="live" />
 *   <TapRippleLogo status="collapsing" onCollapseEnd={() => setStatus('idle')} />
 */
export default function TapRippleLogo({
  status = "idle",
  size = 32,
  accent = "#e8935f",
  onCollapseEnd,
}) {
  // No local mirror of `status` needed — the one caller that uses
  // "collapsing" (Dashboard.jsx) already flips its own state back via
  // onCollapseEnd once the ripple finishes, which flows straight back down
  // as a new `status` prop. This effect's only job is firing that callback
  // after the animation's actual duration.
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
          : "TapStudy"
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

        /* idle: rings visible but static and faint */
        .tap-ripple--idle .tap-ripple__ring--inner {
          opacity: 0.55;
        }
        .tap-ripple--idle .tap-ripple__ring--outer {
          opacity: 0.28;
        }

        /* live: rings loop outward continuously, dot pulses gently */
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

        /* collapsing: one ripple burst outward then everything settles */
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
          .tap-ripple__dot {
            animation: none !important;
          }
          .tap-ripple--idle .tap-ripple__ring--inner { opacity: 0.55; }
          .tap-ripple--idle .tap-ripple__ring--outer { opacity: 0.28; }
        }
      `}</style>
    </div>
  );
}
