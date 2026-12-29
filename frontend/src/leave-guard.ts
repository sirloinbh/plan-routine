import { useEffect, useRef, useState } from 'react';

// While `dirty`, leaving the page would lose input. BrowserRouter has no route blocker, and the router that has one
// adds 11 KiB to every first load (#535), so each way out is held back here:
// - a reload or closing the tab gets the browser's own prompt;
// - a link and navigation from code (the top-bar search) wait in `GuardedNavigation` (guarded-navigation.tsx);
// - back and forward: a copy of the current history entry (the "guard entry") is pushed on top, so Back lands on the
//   page itself; the guard then steps forward again and asks. "Leave" goes two steps back, to the page before this one.
// The screen shows its confirm dialog while `pending` is true: `stay` closes it, `leave` goes where the owner was going.
export type LeaveGuard = { pending: boolean; stay: () => void; leave: () => void };
type Leaving = { kind: 'navigate'; go: () => void } | { kind: 'history' };

/** Set while a page has unsaved input: takes the navigation that would leave it. */
let hold: ((go: () => void) => void) | null = null;

/** Hands `go` to the page with unsaved input, which runs it once the owner chose to leave. False: nothing is unsaved. */
export function holdNavigation(go: () => void): boolean {
  hold?.(go);
  return hold !== null;
}

const onGuardEntry = () =>
  (window.history.state as { leaveGuard?: boolean } | null)?.leaveGuard === true;

export function useLeaveGuard(dirty: boolean): LeaveGuard {
  const [leaving, setLeaving] = useState<Leaving | null>(null);
  // Set once the owner chose to leave, so the cleanup below does not undo a step the leave already takes.
  const left = useRef(false);

  useEffect(() => {
    if (!dirty) return;
    left.current = false;
    // Popstate events our own history.go(1) causes, which must not ask again.
    let ownSteps = 0;
    window.history.pushState(
      { ...(window.history.state as object | null), leaveGuard: true },
      '',
      window.location.href,
    );

    const beforeUnload = (event: BeforeUnloadEvent) => event.preventDefault();
    const holdBack = (go: () => void) => setLeaving({ kind: 'navigate', go });
    hold = holdBack;
    const popped = () => {
      // The leave itself steps back through history; the page is going away, so do not ask again.
      if (left.current) return;
      if (ownSteps > 0) {
        ownSteps -= 1;
        return;
      }
      // Back moved off the guard entry onto a copy of this page: step forward again and ask.
      ownSteps += 1;
      window.history.go(1);
      setLeaving({ kind: 'history' });
    };
    window.addEventListener('beforeunload', beforeUnload);
    window.addEventListener('popstate', popped);
    return () => {
      window.removeEventListener('beforeunload', beforeUnload);
      window.removeEventListener('popstate', popped);
      if (hold === holdBack) hold = null;
      // Saved or discarded: the guard entry is no longer needed, so step back off it (it stays as a forward entry).
      // Never from another page's entry: that would jump back from the page the owner just opened (#535).
      if (!left.current && ownSteps === 0 && onGuardEntry()) window.history.go(-1);
      setLeaving(null);
    };
  }, [dirty]);

  return {
    pending: leaving !== null,
    stay: () => setLeaving(null),
    leave: () => {
      const target = leaving;
      setLeaving(null);
      left.current = true;
      if (target?.kind === 'history') window.history.go(-2);
      else target?.go();
    },
  };
}
