import { useState } from 'react';

import { Disclosure } from './components/disclosure/disclosure';
import { LoadingRegion, RetryButton } from './components/load-state/load-state';
import { Button } from './components/ui/button';
import { Notice } from './components/ui/notice';
import { Spinner } from './components/ui/spinner';
import { apiKey, useApiQuery } from './lib/query';
import { errorText } from './lib/use-notice';
import type { Routine } from './routines';
import type { RoutineList } from './use-routine-list';

/** #543 The archived routines of the page's cadence, closed at first and loaded when it opens. */
export function ArchivedRoutines({ list }: { list: RoutineList }) {
  const [open, setOpen] = useState(false);
  // The key starts with the active list's key, so every change made there loads this list again too.
  const query = useApiQuery<{ routines: Routine[] }>(
    apiKey('/api/routines', list.cadence, 'archived'),
    `/api/routines?cadence=${list.cadence}&archived=true`,
    { enabled: open, staleTime: 0 },
  );
  const routines = query.data?.routines;
  return (
    <Disclosure summary="Archived routines" onOpenChange={setOpen}>
      <div className="flex flex-col gap-3">
        <Notice
          notice={query.error ? { kind: 'error', text: errorText(query.error) } : undefined}
        />
        {query.isError && (
          <RetryButton className="self-start" onRetry={() => void query.refetch()}>
            Reload the archived routines
          </RetryButton>
        )}
        {open && !routines && !query.isError && (
          <LoadingRegion label="Loading the archived routines" />
        )}
        {routines?.length === 0 && <p className="text-muted-foreground">No archived routines</p>}
        {routines && routines.length > 0 && (
          <ul aria-label="Archived routines" className="flex flex-col">
            {routines.map((routine) => (
              <li
                key={routine.id}
                className="flex items-center justify-between gap-2 border-b py-2 last:border-b-0"
              >
                <span className="min-w-0 text-body break-words">{routine.name}</span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  aria-label={`Restore ${routine.name}`}
                  data-focus-key={`restore-${routine.id}`}
                  disabled={list.busy}
                  onClick={() => void list.restore(routine)}
                >
                  {list.pending === `restore:${routine.id}` && (
                    <Spinner size="sm" label="Working" />
                  )}
                  Restore
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Disclosure>
  );
}
