import { useEffect, useRef, useState } from 'react';

// #410 When the confetti of a finished day plays (the page is day-streak.tsx).

/**
 * True for one moment when `complete` turns true on a day that was open when this page showed it, and only the
 * first time that day (kept in localStorage), so reopening the page or unchecking and checking again does not repeat it.
 */
export function useFirstCompletion(date: string | undefined, complete: boolean) {
  const last = useRef<{ date: string; complete: boolean } | null>(null);
  const [burst, setBurst] = useState(false);
  useEffect(() => {
    if (!date) return;
    const before = last.current?.date === date ? last.current.complete : null;
    last.current = { date, complete };
    if (before !== false || !complete) return;
    const key = `plan-routine:completed:${date}`;
    try {
      if (window.localStorage.getItem(key)) return;
      window.localStorage.setItem(key, '1');
    } catch {
      // No storage: the burst may repeat, which is harmless.
    }
    setBurst(true);
  }, [date, complete]);
  return { burst, end: () => setBurst(false) };
}
