import React from 'react';

interface SnowflakeSpec {
  id: number;
  leftPct: number;
  sizePx: number;
  fallDurationSec: number;
  delaySec: number;
  swayPx: number;
  opacity: number;
  crystalline: boolean;
}

// Deterministic, balanced distribution across viewport widths so snow never clusters
// or causes layout shift. Uses calm slow speeds suited to an executive workspace.
const SNOWFLAKES: SnowflakeSpec[] = [
  { id: 1, leftPct: 3, sizePx: 5, fallDurationSec: 15.5, delaySec: -2.1, swayPx: 14, opacity: 0.55, crystalline: false },
  { id: 2, leftPct: 7, sizePx: 10, fallDurationSec: 19.0, delaySec: -8.4, swayPx: -18, opacity: 0.42, crystalline: true },
  { id: 3, leftPct: 12, sizePx: 4, fallDurationSec: 13.8, delaySec: -5.2, swayPx: 10, opacity: 0.5, crystalline: false },
  { id: 4, leftPct: 16, sizePx: 8, fallDurationSec: 17.6, delaySec: -11.3, swayPx: -14, opacity: 0.45, crystalline: true },
  { id: 5, leftPct: 21, sizePx: 5, fallDurationSec: 14.9, delaySec: -1.4, swayPx: 16, opacity: 0.52, crystalline: false },
  { id: 6, leftPct: 25, sizePx: 6, fallDurationSec: 16.4, delaySec: -9.8, swayPx: -12, opacity: 0.48, crystalline: false },
  { id: 7, leftPct: 30, sizePx: 11, fallDurationSec: 20.5, delaySec: -4.6, swayPx: 20, opacity: 0.38, crystalline: true },
  { id: 8, leftPct: 35, sizePx: 4, fallDurationSec: 13.2, delaySec: -7.9, swayPx: -10, opacity: 0.5, crystalline: false },
  { id: 9, leftPct: 40, sizePx: 7, fallDurationSec: 17.0, delaySec: -13.1, swayPx: 15, opacity: 0.44, crystalline: false },
  { id: 10, leftPct: 45, sizePx: 9, fallDurationSec: 18.8, delaySec: -3.3, swayPx: -16, opacity: 0.4, crystalline: true },
  { id: 11, leftPct: 50, sizePx: 5, fallDurationSec: 14.5, delaySec: -10.5, swayPx: 12, opacity: 0.52, crystalline: false },
  { id: 12, leftPct: 55, sizePx: 6, fallDurationSec: 16.8, delaySec: -6.0, swayPx: -15, opacity: 0.46, crystalline: false },
  { id: 13, leftPct: 60, sizePx: 10, fallDurationSec: 19.6, delaySec: -14.2, swayPx: 18, opacity: 0.4, crystalline: true },
  { id: 14, leftPct: 65, sizePx: 4, fallDurationSec: 13.6, delaySec: -2.8, swayPx: -11, opacity: 0.48, crystalline: false },
  { id: 15, leftPct: 70, sizePx: 8, fallDurationSec: 17.8, delaySec: -8.9, swayPx: 14, opacity: 0.44, crystalline: true },
  { id: 16, leftPct: 75, sizePx: 5, fallDurationSec: 15.1, delaySec: -12.0, swayPx: -13, opacity: 0.52, crystalline: false },
  { id: 17, leftPct: 80, sizePx: 6, fallDurationSec: 16.2, delaySec: -4.1, swayPx: 15, opacity: 0.46, crystalline: false },
  { id: 18, leftPct: 85, sizePx: 11, fallDurationSec: 21.0, delaySec: -15.6, swayPx: -19, opacity: 0.38, crystalline: true },
  { id: 19, leftPct: 90, sizePx: 5, fallDurationSec: 14.2, delaySec: -6.7, swayPx: 11, opacity: 0.5, crystalline: false },
  { id: 20, leftPct: 95, sizePx: 8, fallDurationSec: 18.2, delaySec: -10.2, swayPx: -14, opacity: 0.42, crystalline: true },
  { id: 21, leftPct: 18, sizePx: 4, fallDurationSec: 16.0, delaySec: -15.0, swayPx: 9, opacity: 0.42, crystalline: false },
  { id: 22, leftPct: 43, sizePx: 5, fallDurationSec: 15.8, delaySec: -0.6, swayPx: -12, opacity: 0.45, crystalline: false },
  { id: 23, leftPct: 68, sizePx: 4, fallDurationSec: 14.7, delaySec: -5.4, swayPx: 11, opacity: 0.46, crystalline: false },
  { id: 24, leftPct: 88, sizePx: 6, fallDurationSec: 17.3, delaySec: -1.9, swayPx: -13, opacity: 0.44, crystalline: false },
];

interface ChristmasSnowfallProps {
  /** 'viewport' for Login screen, 'workspace' for Dashboard content area */
  variant?: 'viewport' | 'workspace';
}

/**
 * Gentle, compositor-only falling snow overlay.
 * Pointer-events disabled, aria-hidden, print:hidden, and respects prefers-reduced-motion.
 */
export const ChristmasSnowfall: React.FC<ChristmasSnowfallProps> = ({
  variant = 'viewport',
}) => {
  const containerClass = `christmas-snow-layer fixed inset-0 z-20 pointer-events-none overflow-hidden select-none print:hidden ${
    variant === 'workspace' ? 'opacity-80' : 'opacity-100'
  }`;

  return (
    <div className={containerClass} aria-hidden="true">
      {SNOWFLAKES.map((flake) => (
        <span
          key={flake.id}
          className="christmas-snowflake"
          style={
            {
              left: `${flake.leftPct}%`,
              width: `${flake.sizePx}px`,
              height: `${flake.sizePx}px`,
              '--snow-duration': `${flake.fallDurationSec}s`,
              '--snow-delay': `${flake.delaySec}s`,
              '--snow-sway': `${flake.swayPx}px`,
              '--snow-opacity': flake.opacity,
            } as React.CSSProperties
          }
        >
          {flake.crystalline ? (
            <svg
              viewBox="0 0 16 16"
              fill="none"
              className="w-full h-full drop-shadow-[0_1px_1.5px_rgba(27,42,94,0.22)]"
            >
              <path
                d="M8 1.5V14.5M1.5 8H14.5M3.4 3.4L12.6 12.6M12.6 3.4L3.4 12.6"
                stroke="#B8CBE6"
                strokeWidth="1.25"
                strokeLinecap="round"
              />
              <circle cx="8" cy="8" r="1.4" fill="#FFFFFF" />
            </svg>
          ) : (
            <span className="block w-full h-full rounded-full bg-white border border-[#B8CBE6]/75 shadow-[0_1px_2px_rgba(27,42,94,0.18)]" />
          )}
        </span>
      ))}
    </div>
  );
};

interface FairyBulb {
  cx: number;
  cy: number;
  color: string;
  glow: string;
  durationSec: number;
  delaySec: number;
}

// Harmonized jewel-toned palette matching Trairanga Crimson, Pine Evergreen,
// Warm Candlelight Gold, and Frosted Ice Blue on a graceful scalloped cord.
const BULB_PALETTE = [
  { color: '#C8102E', glow: 'rgba(200, 16, 46, 0.45)' },  // Siam Crimson
  { color: '#D97706', glow: 'rgba(217, 119, 6, 0.45)' },  // Candlelight Gold
  { color: '#047857', glow: 'rgba(4, 120, 87, 0.42)' },   // Pine Evergreen
  { color: '#60A5FA', glow: 'rgba(96, 165, 250, 0.42)' }, // Frosted Ice
];

function buildFairyBulbs(count: number, width: number, sagY: number): FairyBulb[] {
  const bulbs: FairyBulb[] = [];
  const swags = 6;
  const swagWidth = width / swags;

  for (let i = 0; i < count; i++) {
    const t = (i + 0.5) / count;
    const x = t * width;
    const localT = (x % swagWidth) / swagWidth;
    // Parabolic drape matching the quadratic Bezier wire curve
    const wireY = 2 + 4 * sagY * localT * (1 - localT);
    const palette = BULB_PALETTE[i % BULB_PALETTE.length];
    bulbs.push({
      cx: Math.round(x * 10) / 10,
      cy: Math.round((wireY + 4.2) * 10) / 10,
      color: palette.color,
      glow: palette.glow,
      durationSec: 3.1 + ((i * 7) % 5) * 0.42,
      delaySec: -((i * 0.55) % 3.6),
    });
  }
  return bulbs;
}

const FAIRY_BULBS_WIDE = buildFairyBulbs(24, 1200, 10);

function buildWirePath(width: number, sagY: number): string {
  const swags = 6;
  const seg = width / swags;
  let d = `M 0 2`;
  for (let i = 0; i < swags; i++) {
    const ctrlX = i * seg + seg / 2;
    const endX = (i + 1) * seg;
    // Control point y for quadratic bezier so midpoint reaches 2 + sagY
    const ctrlY = 2 + sagY * 2;
    d += ` Q ${ctrlX} ${ctrlY} ${endX} 2`;
  }
  return d;
}

const FAIRY_WIRE_PATH = buildWirePath(1200, 10);

interface ChristmasFairyLightsProps {
  /** 'top' drapes from top of Login viewport; 'header' hangs cleanly beneath Dashboard top bar */
  placement?: 'top' | 'header';
}

/**
 * Ultra-slender draped fairy light strand with gentle staggered twinkle.
 * Non-interactive, print-hidden, zero layout height impact when absolute-positioned.
 */
export const ChristmasFairyLights: React.FC<ChristmasFairyLightsProps> = ({
  placement = 'header',
}) => {
  const wrapperClass =
    placement === 'top'
      ? 'fixed top-0 inset-x-0 z-30 h-6 pointer-events-none overflow-hidden select-none print:hidden'
      : 'absolute left-0 right-0 top-full -mt-[1px] z-30 h-5 pointer-events-none overflow-hidden select-none print:hidden';

  return (
    <div className={wrapperClass} aria-hidden="true">
      <svg
        viewBox="0 0 1200 22"
        preserveAspectRatio="none"
        className="w-full h-full overflow-visible"
      >
        <path
          d={FAIRY_WIRE_PATH}
          fill="none"
          stroke="#94A3B8"
          strokeOpacity="0.45"
          strokeWidth="1.15"
        />
        {FAIRY_BULBS_WIDE.map((bulb, idx) => (
          <g key={idx}>
            {/* Tiny metallic socket */}
            <rect
              x={bulb.cx - 1.3}
              y={bulb.cy - 4.2}
              width="2.6"
              height="2.1"
              rx="0.6"
              fill="#64748B"
              fillOpacity="0.65"
            />
            {/* Soft warm halo */}
            <circle
              cx={bulb.cx}
              cy={bulb.cy}
              r="5.6"
              fill={bulb.glow}
              className="christmas-bulb-glow"
              style={
                {
                  '--twinkle-duration': `${bulb.durationSec}s`,
                  '--twinkle-delay': `${bulb.delaySec}s`,
                } as React.CSSProperties
              }
            />
            {/* Crisp bulb core */}
            <ellipse
              cx={bulb.cx}
              cy={bulb.cy}
              rx="2.2"
              ry="3.1"
              fill={bulb.color}
              className="christmas-bulb-core"
              style={
                {
                  '--twinkle-duration': `${bulb.durationSec}s`,
                  '--twinkle-delay': `${bulb.delaySec}s`,
                } as React.CSSProperties
              }
            />
          </g>
        ))}
      </svg>
    </div>
  );
};

interface ChristmasGreetingCueProps {
  /** 'header' renders inline beside Dashboard heading; 'login' centers quietly beneath brand title */
  variant?: 'header' | 'login';
}

/**
 * Quiet, unboxed editorial seasonal cue (zero pill boxes or cartoon badges).
 */
export const ChristmasGreetingCue: React.FC<ChristmasGreetingCueProps> = ({
  variant = 'header',
}) => {
  if (variant === 'login') {
    return (
      <div className="inline-flex items-center justify-center gap-1.5 text-[11px] font-medium tracking-[0.04em] text-[#A51931] print:hidden">
        <ChristmasStarMark className="w-3 h-3 text-[#047857] shrink-0" />
        <span>Season&apos;s Greetings</span>
        <span aria-hidden="true" className="text-[#C6D2E6]">
          ·
        </span>
        <span className="text-[#047857]">Merry Christmas</span>
      </div>
    );
  }

  return (
    <span
      className="hidden md:inline-flex items-center gap-1.5 text-[11px] font-medium text-[#047857] whitespace-nowrap shrink-0 select-none print:hidden"
      title="Season's Greetings — Merry Christmas"
    >
      <span aria-hidden="true" className="text-[#C6D2E6]">
        ·
      </span>
      <ChristmasStarMark className="w-3 h-3 text-[#C8102E] shrink-0" />
      <span className="text-[#A51931]">Season&apos;s Greetings</span>
    </span>
  );
};

const ChristmasStarMark: React.FC<{ className?: string }> = ({ className }) => (
  <svg
    viewBox="0 0 16 16"
    fill="none"
    aria-hidden="true"
    className={className}
  >
    <path
      d="M8 1.25L9.45 6.05L14.25 7.5L9.45 8.95L8 13.75L6.55 8.95L1.75 7.5L6.55 6.05L8 1.25Z"
      fill="currentColor"
    />
  </svg>
);
