import { useEffect, useState } from 'react';

/**
 * Returns true during the annual Christmas window:
 * December 1 (00:00:00) through December 26 (23:59:59.999) local time every year.
 */
export function isChristmasSeasonActive(date: Date = new Date()): boolean {
  const month = date.getMonth(); // 0-indexed: 11 === December
  const day = date.getDate();
  return month === 11 && day >= 1 && day <= 26;
}

/**
 * Computes milliseconds remaining until the next local midnight (+2s safety buffer)
 * so long-running browser sessions automatically activate on Dec 1 and retire on Dec 27.
 */
function msUntilNextLocalMidnight(now: Date = new Date()): number {
  const nextMidnight = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() + 1,
    0,
    0,
    2,
    0
  );
  return Math.max(1000, nextMidnight.getTime() - now.getTime());
}

/**
 * Reactive annual Christmas season hook (Dec 1 – Dec 26 inclusive every year).
 * Automatically re-checks at local midnight and on window focus so open tabs
 * transition cleanly at 00:00 on December 27 without needing a reload.
 */
export function useChristmasSeason(): boolean {
  const [active, setActive] = useState<boolean>(() => isChristmasSeasonActive());

  useEffect(() => {
    let timeoutId: number | undefined;

    const syncAndSchedule = () => {
      setActive(isChristmasSeasonActive());
      timeoutId = window.setTimeout(syncAndSchedule, msUntilNextLocalMidnight());
    };

    syncAndSchedule();

    const handleVisibilityOrFocus = () => {
      setActive(isChristmasSeasonActive());
    };

    window.addEventListener('focus', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);

    return () => {
      if (timeoutId !== undefined) {
        window.clearTimeout(timeoutId);
      }
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
    };
  }, []);

  return active;
}
