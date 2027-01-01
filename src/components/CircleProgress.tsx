import React from 'react';
import { motion } from 'motion/react';

interface CircleProgressProps {
  percentage: number;
  size?: number;
  strokeWidth?: number;
  label?: string;
  sublabel?: string;
  showPercent?: boolean;
}

export const CircleProgress: React.FC<CircleProgressProps> = ({
  percentage,
  size = 44,
  strokeWidth = 3.5,
  label,
  sublabel,
  showPercent = true,
}) => {
  const safePct = Math.max(0, Math.min(100, Math.round(Number(percentage) || 0)));
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (safePct / 100) * circumference;

  let strokeColor = '#88a4b8'; // Slate for 0%
  if (safePct >= 100) {
    strokeColor = '#6f9954'; // Moss for completed
  } else if (safePct > 0) {
    strokeColor = '#C8102E'; // Tawny for in-progress
  }

  const fontSize = size >= 84 ? 'text-lg' : size >= 56 ? 'text-xs' : 'text-[10px]';

  return (
    <div className="inline-flex items-center gap-3 shrink-0">
      <div
        className="relative inline-flex items-center justify-center shrink-0"
        style={{ width: size, height: size }}
        role="progressbar"
        aria-valuenow={safePct}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={label ? `${label}: ${safePct}%` : `${safePct}% complete`}
      >
        <svg width={size} height={size} className="-rotate-90 overflow-visible">
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            stroke="#e4ecf1"
            strokeWidth={strokeWidth}
            fill="transparent"
          />
          <motion.circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            stroke={strokeColor}
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeDasharray={circumference}
            initial={{ strokeDashoffset: circumference }}
            animate={{ strokeDashoffset: offset }}
            transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
            fill="transparent"
          />
        </svg>
        {showPercent && (
          <span
            className={`absolute font-mono tabular-nums font-semibold text-slate-900 ${fontSize}`}
          >
            {safePct}%
          </span>
        )}
      </div>

      {(label || sublabel) && (
        <div className="min-w-0">
          {label && (
            <div className="text-sm font-medium text-slate-900 truncate">
              {label}
            </div>
          )}
          {sublabel && (
            <div className="text-xs text-slate-500 tabular-nums truncate">
              {sublabel}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
