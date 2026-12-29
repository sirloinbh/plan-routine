import { ConfirmDialog } from './components/ui/confirm-dialog';
import type { LeaveGuard } from './leave-guard';

/** The question a page with unsaved input asks before the owner leaves it, the same on every page. */
export function LeaveDialog({ guard }: { guard: LeaveGuard }) {
  return (
    <ConfirmDialog
      open={guard.pending}
      onOpenChange={(open) => !open && guard.stay()}
      title="Leave without saving?"
      description="What you typed will be lost."
      confirmLabel="Leave"
      onConfirm={guard.leave}
    />
  );
}
