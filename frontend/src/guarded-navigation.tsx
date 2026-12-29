import { type ReactNode, useContext, useMemo } from 'react';
import { type To, UNSAFE_NavigationContext as NavigationContext } from 'react-router';

import { holdNavigation } from './leave-guard';

const staysOnPage = (to: To) => {
  const { pathname, search } = new URL(
    typeof to === 'string' ? to : `${to.pathname ?? ''}${to.search ?? ''}`,
    window.location.href,
  );
  return pathname === window.location.pathname && search === window.location.search;
};

/**
 * Lets a page with unsaved input (useLeaveGuard) hold back links and navigation from code: `Link` and `useNavigate`
 * both move through the router's navigator, which this wraps. It goes right inside the router.
 */
export function GuardedNavigation({ children }: { children: ReactNode }) {
  const context = useContext(NavigationContext);
  const guarded = useMemo(() => {
    const { navigator } = context;
    const guard =
      (move: typeof navigator.push): typeof navigator.push =>
      (to, state, options) => {
        // The held move replaces the guard entry, so the history keeps no extra step.
        const go = () => navigator.replace(to, state, options);
        if (staysOnPage(to) || !holdNavigation(go)) move(to, state, options);
      };
    return {
      ...context,
      navigator: {
        ...navigator,
        push: guard(navigator.push),
        replace: guard(navigator.replace),
      },
    };
  }, [context]);
  return <NavigationContext.Provider value={guarded}>{children}</NavigationContext.Provider>;
}
