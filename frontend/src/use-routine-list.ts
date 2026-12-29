import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useRef, useState } from 'react';

import { toastWithUndo } from './components/toasts/toasts';
import { useFocusRequest } from './focus-moves';
import { useCreateKey } from './lib/create-key';
import { apiKey, type ApiRequest, useApiMutation, useApiQuery } from './lib/query';
import { errorText } from './lib/use-notice';
import type { ProjectLink } from './project-links';
import type { Routine } from './routines';
import { useReloadWhenShown } from './use-date-change';

// What the add form can set besides the name: weekdays, times per week (#245), unit and target amount (#246).
export type Schedule = {
  weekdays: number[];
  timesPerWeek: number | null;
  unit: string;
  target: string;
};
export const noSchedule: Schedule = { weekdays: [], timesPerWeek: null, unit: '', target: '' };

export type RoutineNotice = { kind: 'status' | 'alert'; text: string } | null;

/** Which control to focus: the first of these that exists and is enabled. */
const focusKeys = {
  up: (id: number) => `up-${id}`,
  down: (id: number) => `down-${id}`,
  edit: (id: number) => `edit-${id}`,
  amount: (id: number) => `amount-${id}`,
  schedule: (id: number) => `schedule-${id}`,
  restore: (id: number) => `restore-${id}`,
  renameInput: 'rename-input',
  add: (draftKey: string) => `add-${draftKey}`,
};

// Loads one cadence's routines and changes them. All state lives here (not in child components)
// so per-item editing survives re-renders. After every change made here the lists and checklists
// on the page load again; `refresh` only loads this list again.
export function useRoutineList(cadence: string) {
  const client = useQueryClient();
  // One write to the routines API. The lists are loaded again by `run`, which also does so after a failure.
  const write = useApiMutation<unknown, ApiRequest>((request) => request);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  // The schedule chosen in each add form (#245): weekdays of a daily routine, times per week of a weekly one.
  const [schedules, setSchedules] = useState<Record<string, Schedule>>({});
  const [editing, setEditing] = useState<{ id: number; name: string } | null>(null);
  // The unit and target amount being edited on one routine (#276); the target is text until it is sent.
  const [amountEditing, setAmountEditing] = useState<{
    id: number;
    unit: string;
    target: string;
  } | null>(null);
  // The schedule being edited on one routine (#276): weekdays for a daily routine, times per week for a weekly one.
  const [scheduleEditing, setScheduleEditing] = useState<{
    id: number;
    weekdays: number[];
    timesPerWeek: number | null;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  // Which button started the change: busy disables them all, only this one shows it is working.
  const [pending, setPending] = useState<string | null>(null);
  // The message of a change made here. A failed load shows its own message when there is none.
  const [changeNotice, setNotice] = useState<RoutineNotice>(null);
  // Focus waits for the reload after a change, because moving a row also moves its buttons.
  const changesMade = useRef(0);
  const [loadedVersion, setLoadedVersion] = useState(0);
  const { beginChange, requestFocus } = useFocusRequest(
    () => !busy && loadedVersion >= changesMade.current,
  );

  const routinesKey = apiKey('/api/routines', cadence);
  const key = useCreateKey();
  const routinesQuery = useApiQuery<{ routines: Routine[] }>(
    routinesKey,
    `/api/routines?cadence=${cadence}`,
    { staleTime: 0 },
  );
  // Only offers a choice, so without it a routine simply has nothing to link to. Every list on a page
  // shares this one load, and a failed load is said so rather than looking like "no projects".
  const projectsQuery = useApiQuery<{ projects?: ProjectLink[] }>(
    apiKey('/api/project-links'),
    '/api/project-links',
  );
  const routines = routinesQuery.data?.routines ?? (routinesQuery.isError ? [] : null);
  const projects = projectsQuery.data?.projects ?? [];
  const loadFailed = routinesQuery.isError;
  // False while there is nothing to show: a failed first load is not an empty list (#538).
  const loaded = routinesQuery.data !== undefined;
  const loadNotice: RoutineNotice = routinesQuery.error
    ? { kind: 'alert', text: errorText(routinesQuery.error) }
    : projectsQuery.error
      ? {
          kind: 'alert',
          text: `Could not load the projects a routine can link to. ${errorText(projectsQuery.error)}`,
        }
      : null;
  const notice = changeNotice ?? loadNotice;

  const { refetch: refetchRoutines } = routinesQuery;
  const { refetch: refetchProjects } = projectsQuery;
  const refresh = useCallback(() => {
    void refetchRoutines();
    void refetchProjects();
  }, [refetchRoutines, refetchProjects]);
  // Picks up changes made elsewhere when the page is shown again.
  useReloadWhenShown(refresh);

  const run = async (
    action: () => Promise<unknown>,
    done: string,
    started: string | null = null,
  ) => {
    setBusy(true);
    setPending(started);
    beginChange();
    setNotice(null);
    try {
      await action();
      setNotice({ kind: 'status', text: done });
      return true;
    } catch (error) {
      setNotice({ kind: 'alert', text: (error as Error).message });
      return false;
    } finally {
      // Reload after failures too: a 404 usually means the list is stale (changed elsewhere). The
      // checklist of this cadence on the same page changes with the routines.
      changesMade.current += 1;
      const change = changesMade.current;
      setBusy(false);
      setPending(null);
      void Promise.all([
        client.invalidateQueries({ queryKey: routinesKey }),
        client.invalidateQueries({ queryKey: apiKey('/api/project-links') }),
        client.invalidateQueries({ queryKey: apiKey('/api/checklist') }),
      ]).then(() => setLoadedVersion(change));
    }
  };

  const add = async (draftKey: string, addedTo: string, category?: string) => {
    const name = (drafts[draftKey] ?? '').trim();
    const schedule = schedules[draftKey] ?? noSchedule;
    if (!name) {
      setNotice({ kind: 'alert', text: 'Enter a routine name' });
      return;
    }
    const body = {
      name,
      cadence,
      category,
      ...(schedule.weekdays.length > 0 ? { weekdays: schedule.weekdays } : {}),
      ...(schedule.timesPerWeek ? { timesPerWeek: schedule.timesPerWeek } : {}),
      ...(schedule.unit.trim() ? { unit: schedule.unit.trim() } : {}),
      ...(schedule.unit.trim() && Number(schedule.target) > 0
        ? { targetAmount: Number(schedule.target) }
        : {}),
    };
    const ok = await run(
      () =>
        write.mutateAsync({
          path: '/api/routines',
          method: 'POST',
          body,
          headers: key.headersFor(body),
        }),
      `Added the routine '${name}' to ${addedTo}`,
      `add:${draftKey}`,
    );
    requestFocus([focusKeys.add(draftKey)]);
    if (ok) {
      key.done();
      setDrafts((current) => ({ ...current, [draftKey]: '' }));
      setSchedules((current) => ({ ...current, [draftKey]: noSchedule }));
    }
  };

  const rename = async (draftKey: string) => {
    if (!editing) return;
    const name = editing.name.trim();
    if (!name) {
      setNotice({ kind: 'alert', text: 'Enter a routine name' });
      return;
    }
    const ok = await run(
      () =>
        write.mutateAsync({ path: `/api/routines/${editing.id}`, method: 'PATCH', body: { name } }),
      `Renamed the routine to '${name}'`,
      'rename',
    );
    // A failure keeps the form, unless the routine has gone or the edit was cancelled meanwhile.
    requestFocus([
      ...(ok ? [] : [focusKeys.renameInput]),
      focusKeys.edit(editing.id),
      focusKeys.add(draftKey),
    ]);
    // The routine may have gone, or another one been opened for editing, while this was saving.
    if (ok) setEditing((current) => (current?.id === editing.id ? null : current));
  };

  const cancelEditing = () => {
    beginChange();
    if (editing) requestFocus([focusKeys.edit(editing.id)]);
    setEditing(null);
  };

  const move = async (routine: Routine, direction: 'up' | 'down', draftKey: string) => {
    await run(
      () =>
        write.mutateAsync({
          path: `/api/routines/${routine.id}/move`,
          method: 'POST',
          body: { direction },
        }),
      `Moved the routine '${routine.name}' ${direction === 'up' ? 'up' : 'down'}`,
    );
    // The same button again, or the other one once the row has reached the end of its group.
    const [same, other] =
      direction === 'up'
        ? [focusKeys.up(routine.id), focusKeys.down(routine.id)]
        : [focusKeys.down(routine.id), focusKeys.up(routine.id)];
    requestFocus([same, other, focusKeys.edit(routine.id), focusKeys.add(draftKey)]);
  };

  // #413 A drop: the routine goes to `position` (counted from 0) in one request. The sortable list keeps focus on
  // the grip itself, so no focus is requested here.
  const moveTo = (routine: Routine, position: number) =>
    run(
      () =>
        write.mutateAsync({
          path: `/api/routines/${routine.id}/move`,
          method: 'POST',
          body: { position },
        }),
      `Moved the routine '${routine.name}' to place ${position + 1}`,
    );

  // Undo of an archive, or Restore in the archived list (#543): the routine returns at the end of its group with its past records.
  const restore = async (routine: Routine) => {
    const ok = await run(
      () => write.mutateAsync({ path: `/api/routines/${routine.id}/restore`, method: 'POST' }),
      `Restored the routine '${routine.name}'`,
      `restore:${routine.id}`,
    );
    requestFocus([ok ? focusKeys.edit(routine.id) : focusKeys.restore(routine.id)]);
  };

  // `neighbours` are the next places to land, because the routine's own row is about to go.
  const archive = async (routine: Routine, neighbours: number[], draftKey: string) => {
    const ok = await run(
      () => write.mutateAsync({ path: `/api/routines/${routine.id}/archive`, method: 'POST' }),
      `Archived the routine '${routine.name}'. Past records are kept`,
      `archive:${routine.id}`,
    );
    // The archive is one press; the way back is this toast (#413), as the server can restore it.
    if (ok) {
      toastWithUndo({
        message: `Archived '${routine.name}'`,
        onUndo: () => void restore(routine),
      });
    }
    // If it failed the row is still there, so stay on it.
    requestFocus([
      ...(ok ? [] : [focusKeys.edit(routine.id)]),
      ...neighbours.map(focusKeys.edit),
      focusKeys.add(draftKey),
    ]);
  };

  const setSchedule = (draftKey: string, schedule: Schedule) =>
    setSchedules((current) => ({ ...current, [draftKey]: schedule }));
  const setDraft = (draftKey: string, value: string) =>
    setDrafts((current) => ({ ...current, [draftKey]: value }));

  const startAmountEditing = (routine: Routine) => {
    setEditing(null);
    setAmountEditing({
      id: routine.id,
      unit: routine.unit ?? '',
      target: routine.targetAmount ? String(routine.targetAmount) : '',
    });
  };

  const startScheduleEditing = (routine: Routine) => {
    setEditing(null);
    setAmountEditing(null);
    setScheduleEditing({
      id: routine.id,
      weekdays: routine.weekdays ?? [],
      timesPerWeek: routine.timesPerWeek ?? null,
    });
  };

  const saveSchedule = async (routine: Routine) => {
    if (!scheduleEditing || scheduleEditing.id !== routine.id) return;
    const ok = await run(
      () =>
        write.mutateAsync({
          path: `/api/routines/${routine.id}/schedule`,
          method: 'PUT',
          body:
            routine.cadence === 'daily'
              ? { weekdays: scheduleEditing.weekdays.length ? scheduleEditing.weekdays : null }
              : { timesPerWeek: scheduleEditing.timesPerWeek },
        }),
      `Saved the schedule of the routine '${routine.name}'`,
      'schedule',
    );
    requestFocus([...(ok ? [] : [focusKeys.schedule(routine.id)]), focusKeys.edit(routine.id)]);
    if (ok) setScheduleEditing((current) => (current?.id === routine.id ? null : current));
  };

  const saveAmount = async (routine: Routine) => {
    if (!amountEditing || amountEditing.id !== routine.id) return;
    const unit = amountEditing.unit.trim();
    const target = amountEditing.target.trim();
    if (target !== '' && !unit) {
      setNotice({ kind: 'alert', text: 'Enter a unit for the target' });
      return;
    }
    if (target !== '' && !(Number(target) > 0)) {
      setNotice({ kind: 'alert', text: 'The target must be a number above 0' });
      return;
    }
    const ok = await run(
      () =>
        write.mutateAsync({
          path: `/api/routines/${routine.id}/amount`,
          method: 'PUT',
          body: { unit: unit || null, targetAmount: target === '' ? null : Number(target) },
        }),
      `Saved the amount of the routine '${routine.name}'`,
      'amount',
    );
    requestFocus([...(ok ? [] : [focusKeys.amount(routine.id)]), focusKeys.edit(routine.id)]);
    if (ok) setAmountEditing((current) => (current?.id === routine.id ? null : current));
  };

  const setProjectLink = async (routine: Routine, projectLinkId: number | null) => {
    if (busy) return;
    await run(
      () =>
        write.mutateAsync({
          path: `/api/routines/${routine.id}/project-link`,
          method: 'PUT',
          body: { projectLinkId },
        }),
      projectLinkId
        ? `Linked a project to the routine '${routine.name}'`
        : `Unlinked the routine '${routine.name}'`,
    );
    // Disabled while saving, which drops focus.
    requestFocus([`link-${routine.id}`, focusKeys.edit(routine.id)]);
  };

  return {
    cadence,
    routines,
    pending,
    projects,
    setProjectLink,
    scheduleEditing,
    setScheduleEditing,
    startScheduleEditing,
    saveSchedule,
    amountEditing,
    setAmountEditing,
    startAmountEditing,
    saveAmount,
    loadFailed,
    loaded,
    refresh,
    drafts,
    schedules,
    setSchedule,
    editing,
    busy,
    notice,
    add,
    rename,
    move,
    moveTo,
    archive,
    restore,
    setDraft,
    setEditing,
    cancelEditing,
  };
}

export type RoutineList = ReturnType<typeof useRoutineList>;
