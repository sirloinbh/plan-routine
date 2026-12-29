import { useEffect, useRef } from 'react';
import { useBlocker } from 'react-router';

// While `dirty`, leaving the page would lose input, so every way out is held back:
// - a reload or closing the tab gets the browser's own prompt;
// - a link, back and forward, and navigation from code (the top-bar search) wait in the router's blocker (#535).
// The screen shows its confirm dialog while `pending` is true: `stay` closes it, `leave` goes where the owner was going.
export type LeaveGuard = { pending: boolean; stay: () => void; leave: () => void };

export function useLeaveGuard(dirty: boolean): LeaveGuard {
  // A new hash (the skip link) stays on this page.
  const blocker = useBlocker(
    ({ currentLocation: from, nextLocation: to }) =>
      dirty && (from.pathname !== to.pathname || from.search !== to.search),
  );
  const pending = blocker.state === 'blocked';
  // The dialog also reports that it closed after "Leave". A reset then would block the step back that is on its way.
  const leaving = useRef(false);
  useEffect(() => {
    if (pending) leaving.current = false;
  }, [pending]);

  useEffect(() => {
    if (!dirty) return;
    const beforeUnload = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', beforeUnload);
    return () => window.removeEventListener('beforeunload', beforeUnload);
  }, [dirty]);

  return {
    pending,
    stay: () => {
      if (!leaving.current) blocker.reset?.();
    },
    leave: () => {
      leaving.current = true;
      blocker.proceed?.();
    },
  };
}
