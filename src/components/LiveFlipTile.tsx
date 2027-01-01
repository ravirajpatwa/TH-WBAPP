import React, { useCallback, useEffect, useRef, useState } from 'react';
import { RefreshCw } from 'lucide-react';

export interface StaggeredTileWaveOptions {
  enabled: boolean;
  /** Time between flipping the next tile in the staggered wave (ms). */
  stepIntervalMs?: number;
  /** How long a tile lingers on its live insight back face before returning (ms). */
  holdBackMs?: number;
  /** Initial delay before the first tile in this band starts flipping (ms). */
  initialDelayMs?: number;
}

/**
 * Coordinates a gentle Windows Live Tile staggered flip wave across a group of tiles:
 * - Only advances one tile at a time in round-robin sequence
 * - Skips any tile currently hovered or keyboard-focused
 * - Automatically pauses when browser tab is hidden or prefers-reduced-motion is active
 * - Supports instant manual flip on individual tiles without fighting the wave timer
 */
export function useStaggeredTileWave(
  tileIds: readonly string[],
  options: StaggeredTileWaveOptions
) {
  const {
    enabled,
    stepIntervalMs = 3400,
    holdBackMs = 4800,
    initialDelayMs = 2400,
  } = options;

  const [flippedMap, setFlippedMap] = useState<Record<string, boolean>>({});
  const [prefersReducedMotion, setPrefersReducedMotion] = useState<boolean>(
    () => {
      if (typeof window === 'undefined' || !window.matchMedia) return false;
      return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    }
  );

  const pausedSetRef = useRef<Set<string>>(new Set());
  const returnTimersRef = useRef<Map<string, number>>(new Map());
  const cursorRef = useRef<number>(0);
  const idsRef = useRef<readonly string[]>(tileIds);
  idsRef.current = tileIds;
  const enabledRef = useRef<boolean>(enabled);
  enabledRef.current = enabled;

  // Listen for OS prefers-reduced-motion changes
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (e: MediaQueryListEvent) => {
      setPrefersReducedMotion(e.matches);
    };
    setPrefersReducedMotion(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const clearReturnTimer = useCallback((id: string) => {
    const existing = returnTimersRef.current.get(id);
    if (existing !== undefined) {
      window.clearTimeout(existing);
      returnTimersRef.current.delete(id);
    }
  }, []);

  const scheduleReturnToFront = useCallback(
    (id: string, delayMs: number) => {
      clearReturnTimer(id);
      const timer = window.setTimeout(() => {
        returnTimersRef.current.delete(id);
        // If user is currently reading this tile, keep it steady until pointer/focus leaves
        if (pausedSetRef.current.has(id)) return;
        setFlippedMap((prev) => {
          if (!prev[id]) return prev;
          return { ...prev, [id]: false };
        });
      }, delayMs);
      returnTimersRef.current.set(id, timer);
    },
    [clearReturnTimer]
  );

  // Staggered round-robin auto-flip wave
  useEffect(() => {
    if (!enabled || prefersReducedMotion || tileIds.length === 0) {
      return;
    }

    let intervalId: number | null = null;

    const triggerNextWaveStep = () => {
      if (
        typeof document !== 'undefined' &&
        document.visibilityState === 'hidden'
      ) {
        return;
      }
      const ids = idsRef.current;
      if (ids.length === 0) return;

      // Pick the next unpaused tile in sequence
      let chosenId: string | null = null;
      for (let attempt = 0; attempt < ids.length; attempt += 1) {
        const idx = (cursorRef.current + attempt) % ids.length;
        const candidate = ids[idx];
        if (!pausedSetRef.current.has(candidate)) {
          chosenId = candidate;
          cursorRef.current = (idx + 1) % ids.length;
          break;
        }
      }
      if (!chosenId) return;

      const targetId = chosenId;
      setFlippedMap((prev) => {
        const nextVal = !prev[targetId];
        if (nextVal) {
          scheduleReturnToFront(targetId, holdBackMs);
        } else {
          clearReturnTimer(targetId);
        }
        return { ...prev, [targetId]: nextVal };
      });
    };

    const startTimer = window.setTimeout(() => {
      triggerNextWaveStep();
      intervalId = window.setInterval(triggerNextWaveStep, stepIntervalMs);
    }, initialDelayMs);

    return () => {
      window.clearTimeout(startTimer);
      if (intervalId !== null) window.clearInterval(intervalId);
    };
  }, [
    enabled,
    prefersReducedMotion,
    tileIds.length,
    stepIntervalMs,
    holdBackMs,
    initialDelayMs,
    scheduleReturnToFront,
    clearReturnTimer,
  ]);

  // Cleanup all per-tile timers on unmount
  useEffect(() => {
    const timers = returnTimersRef.current;
    return () => {
      timers.forEach((t) => window.clearTimeout(t));
      timers.clear();
    };
  }, []);

  const setPaused = useCallback(
    (id: string, paused: boolean) => {
      if (paused) {
        pausedSetRef.current.add(id);
        clearReturnTimer(id);
      } else {
        pausedSetRef.current.delete(id);
        // When user stops hovering a tile that was on its back face, return gracefully if auto-flip is active
        if (enabledRef.current) {
          setFlippedMap((prev) => {
            if (prev[id]) {
              scheduleReturnToFront(id, Math.min(2600, holdBackMs));
            }
            return prev;
          });
        }
      }
    },
    [clearReturnTimer, scheduleReturnToFront, holdBackMs]
  );

  const toggleFlip = useCallback(
    (id: string) => {
      clearReturnTimer(id);
      setFlippedMap((prev) => {
        const nextVal = !prev[id];
        if (nextVal && enabledRef.current && !pausedSetRef.current.has(id)) {
          scheduleReturnToFront(id, holdBackMs + 2200);
        }
        return { ...prev, [id]: nextVal };
      });
    },
    [clearReturnTimer, scheduleReturnToFront, holdBackMs]
  );

  const isFlipped = useCallback(
    (id: string) => Boolean(flippedMap[id]),
    [flippedMap]
  );

  const resetAllToFront = useCallback(() => {
    returnTimersRef.current.forEach((t) => window.clearTimeout(t));
    returnTimersRef.current.clear();
    setFlippedMap({});
  }, []);

  return {
    isFlipped,
    toggleFlip,
    setPaused,
    resetAllToFront,
    prefersReducedMotion,
  };
}

export interface LiveFlipTileProps {
  flipped: boolean;
  axis?: 'x' | 'y';
  backTone?: 'obsidian' | 'parchment';
  className?: string;
  frontClassName?: string;
  backClassName?: string;
  activeAccent?: boolean;
  ariaLabel: string;
  ariaExpanded?: boolean;
  onClick?: () => void;
  onManualFlip: () => void;
  onHoverChange?: (paused: boolean) => void;
  front: React.ReactNode;
  back: React.ReactNode;
}

/**
 * Reusable 3D Windows Live Tile primitive in the Warm Obsidian / Parchment / Bronze ERP palette.
 * - Both faces share CSS grid-area 1/1 so height never jumps mid-flip
 * - Manual flip control sits outside the 3D transform so it never mirrors or loses hit target
 * - Hover / keyboard focus pauses auto-flip immediately
 */
export const LiveFlipTile: React.FC<LiveFlipTileProps> = ({
  flipped,
  axis = 'x',
  backTone = 'obsidian',
  className = '',
  frontClassName = '',
  backClassName = '',
  activeAccent = false,
  ariaLabel,
  ariaExpanded,
  onClick,
  onManualFlip,
  onHoverChange,
  front,
  back,
}) => {
  const isDarkBack = flipped && backTone === 'obsidian';

  const defaultFrontSurface =
    'bg-white group-hover/tile:bg-[#F7F8FA] text-[#141923]';
  const defaultBackSurface =
    backTone === 'obsidian'
      ? 'bg-[#141923] text-white'
      : 'bg-[#F7F8FA] text-[#141923]';

  return (
    <div
      className={`live-tile-scene group/tile relative w-full h-full ${className}`}
      onMouseEnter={() => onHoverChange?.(true)}
      onMouseLeave={() => onHoverChange?.(false)}
      onFocusCapture={() => onHoverChange?.(true)}
      onBlurCapture={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          onHoverChange?.(false);
        }
      }}
    >
      {/* Main Clickable 3D Flipping Surface */}
      <div
        role="button"
        tabIndex={0}
        aria-label={ariaLabel}
        aria-expanded={ariaExpanded}
        onClick={onClick}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onClick?.();
          }
        }}
        className="w-full h-full text-left cursor-pointer focus-visible:outline-2 focus-visible:outline-[#B81D38] focus-visible:outline-offset-[-2px]"
      >
        <div
          className="live-tile-card"
          data-axis={axis}
          data-flipped={flipped ? 'true' : 'false'}
        >
          {/* FRONT FACE */}
          <div
            aria-hidden={flipped}
            className={`live-tile-face live-tile-face-front relative ${defaultFrontSurface} ${frontClassName}`}
          >
            {front}
          </div>

          {/* BACK FACE */}
          <div
            aria-hidden={!flipped}
            data-axis={axis}
            className={`live-tile-face live-tile-face-back relative ${defaultBackSurface} ${backClassName}`}
          >
            {back}
          </div>
        </div>
      </div>

      {/* Subtle 2-Segment Face Indicator + Manual Flip Trigger */}
      <div className="absolute bottom-2 right-2 z-10 flex items-center gap-1.5">
        <span
          aria-hidden="true"
          className="inline-flex items-center gap-0.5 pointer-events-none"
        >
          <span
            className={`block h-[2px] rounded-full transition-opacity duration-200 ${
              !flipped
                ? 'w-2.5 bg-[#B81D38]'
                : isDarkBack
                ? 'w-1.5 bg-white/30'
                : 'w-1.5 bg-[#141923]/20'
            }`}
          />
          <span
            className={`block h-[2px] rounded-full transition-opacity duration-200 ${
              flipped
                ? 'w-2.5 bg-[#B81D38]'
                : 'w-1.5 bg-[#141923]/20'
            }`}
          />
        </span>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onManualFlip();
          }}
          title={flipped ? 'Flip to primary metric' : 'Flip to live insight'}
          aria-label={
            flipped
              ? `Flip ${ariaLabel} to primary metric`
              : `Flip ${ariaLabel} to live insight`
          }
          className={`w-5 h-5 inline-flex items-center justify-center rounded transition-opacity duration-150 cursor-pointer opacity-60 group-hover/tile:opacity-100 focus-visible:opacity-100 ${
            isDarkBack
              ? 'text-white/80 hover:text-white'
              : 'text-[#596273] hover:text-[#B81D38]'
          }`}
        >
          <RefreshCw
            className={`w-3 h-3 transition-transform duration-[240ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
              flipped ? 'rotate-180' : ''
            }`}
          />
        </button>
      </div>

      {/* Bottom Accent Active Hairline */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute bottom-0 inset-x-0 h-[2px] bg-[#B81D38] transition-opacity duration-150 ${
          activeAccent ? 'opacity-100' : 'opacity-0'
        }`}
      />
    </div>
  );
};
