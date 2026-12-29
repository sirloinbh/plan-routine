import { type ComponentType, lazy } from 'react';

// Pages whose chunk failed while they were being shown; each entry gives its page a new try.
const failedPages = new Set<() => void>();

/**
 * Lets every page that failed to load try again the next time it is opened (#526): React.lazy keeps a failed import for
 * good. Call it once the error screen is up, not while the failed page is still rendering, or that render would start
 * the import again and again.
 */
export function renewFailedPages() {
  for (const renew of failedPages) renew();
  failedPages.clear();
}

/**
 * A page loaded on first use (#401). Until its chunk arrives the nearest Suspense shows its fallback; once
 * `preload()` has resolved (the app calls it when the browser is idle, tests may call it up front) the page
 * renders at once, with no extra suspended render. A chunk that failed to load makes the page throw, which the
 * PageErrorBoundary shows; see `renewFailedPages` for the next try.
 */
export function lazyPage<P extends object>(load: () => Promise<ComponentType<P>>) {
  let loaded: ComponentType<P> | undefined;
  const preload = () =>
    load().then((component) => {
      loaded = component;
      return { default: component };
    });
  const createLazy = () =>
    lazy(() =>
      preload().catch((cause: unknown) => {
        failedPages.add(() => {
          Lazy = createLazy();
        });
        throw cause;
      }),
    ) as unknown as ComponentType<P>;
  let Lazy = createLazy();
  const Page = (props: P) => {
    const Loaded = loaded;
    return Loaded ? <Loaded {...props} /> : <Lazy {...props} />;
  };
  return Object.assign(Page, { preload });
}
