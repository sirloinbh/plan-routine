import { Component, type ReactNode } from 'react';
import { useLocation } from 'react-router';

import { ErrorState } from './components/error-screens/error-screens';
import { renewFailedPages } from './lib/lazy-page';

type Props = { path: string; onReload: () => void; children: ReactNode };

class Boundary extends Component<Props, { failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override componentDidCatch() {
    renewFailedPages();
  }

  // Another page gets its own try. Only an error that was already on screen is cleared: one that comes with the move
  // belongs to the new page.
  override componentDidUpdate(previous: Props, before: { failed: boolean }) {
    if (before.failed && previous.path !== this.props.path) this.setState({ failed: false });
  }

  override render() {
    if (!this.state.failed) return this.props.children;
    return (
      <ErrorState
        title="This page could not be shown"
        retryLabel="Reload"
        onRetry={this.props.onReload}
      />
    );
  }
}

/**
 * Shows an error with a Reload button instead of a page that failed to load or to render, so the menu around it stays
 * usable (#526). A tab left open across a deploy asks for page chunks the server no longer has, and only a reload
 * fetches the new ones. Opening another page clears the error.
 */
export function PageErrorBoundary({
  children,
  onReload = () => window.location.reload(),
}: {
  children: ReactNode;
  onReload?: () => void;
}) {
  const { pathname } = useLocation();
  return (
    <Boundary path={pathname} onReload={onReload}>
      {children}
    </Boundary>
  );
}
