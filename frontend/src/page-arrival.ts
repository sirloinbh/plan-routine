import { createContext, type RefObject, useContext, useEffect } from 'react';
import { useLocation, useNavigationType } from 'react-router';

// #551 What a page does when it opens: its own browser title, and the focus on its heading after a move inside the app.

/** The address of the page shown last, kept by the app. The first page leaves the focus where the browser put it. */
export const LastPage = createContext<RefObject<string | null>>({ current: null });

/** The page heading's id. The Level page's heading (a managed page) cannot take the focus, so its main area does. */
export const pageHeadingId = 'page-title';
const pageStart = () =>
  document.querySelector<HTMLElement>(`#${pageHeadingId}[tabindex]`) ??
  document.getElementById('main');

/** How long a dialog that is closing may still hand the focus back to its opener. */
const closingTime = 1000;

/**
 * Focuses the start of the page. A page chosen in a dialog (the More sheet, the search) opens while that dialog closes,
 * and the dialog then returns the focus to the button it was opened from; that one return is sent to the page instead.
 */
function focusPage(preventScroll: boolean) {
  pageStart()?.focus({ preventScroll });
  const stop = new AbortController();
  const { signal } = stop;
  const onFocus = (event: FocusEvent) => {
    const target = event.target as HTMLElement;
    if (target.closest('main, [role="dialog"]')) return;
    stop.abort();
    pageStart()?.focus({ preventScroll });
  };
  document.addEventListener('focusin', onFocus, { signal });
  // The owner went on by themselves: their focus is not the dialog's.
  document.addEventListener('pointerdown', () => stop.abort(), { signal, capture: true });
  document.addEventListener('keydown', () => stop.abort(), { signal, capture: true });
  setTimeout(() => stop.abort(), closingTime);
}

export function usePageArrival(title: string) {
  const { pathname } = useLocation();
  const back = useNavigationType() === 'POP';
  const last = useContext(LastPage);

  useEffect(() => {
    document.title = `${title} · Plan · Practice · Routine · Feedback`;
  }, [title]);

  useEffect(() => {
    const from = last.current;
    last.current = pathname;
    // Going back keeps the place the browser scrolled to.
    if (from !== null && from !== pathname) focusPage(back);
  }, [last, pathname, back]);
}
