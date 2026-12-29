import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';

import { toastWithUndo } from './components/toasts/toasts';
import { useFocusRequest } from './focus-moves';
import { useCreateKey } from './lib/create-key';
import { apiKey, type ApiRequest, useApiMutation, useApiQuery } from './lib/query';
import { errorText } from './lib/use-notice';
import type { ProjectLink } from './project-links';
import { dailyCategories } from './routine-groups';
import { droppedRoutine, sameOrder, withGroupOrder } from './routine-order';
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

// How long the order must stay still before it is saved, so holding an arrow key sends one request (#549).
const orderSaveDelayMs = 400;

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
  const [editing, setEditing] = useState<{
    id: number;
    name: string;
    /** The category chosen for a daily routine (#546). */
    category: string | null;
    /** Its category when the form opened. */
    openedIn: string | null;
  } | null>(null);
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
  // Orders on screen that the server may not have yet (#549): the ids of each moved group, laid over what was loaded.
  const [orders, setOrders] = useState<number[][]>([]);
  const loadedRoutines = routinesQuery.data?.routines;
  const orderedRoutines = useMemo(
    () => loadedRoutines && orders.reduce((list, ids) => withGroupOrder(list, ids), loadedRoutines),
    [loadedRoutines, orders],
  );
  const routines = orderedRoutines ?? (routinesQuery.isError ? [] : null);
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

  // The move not sent yet, and the moves on their way. Each request moves one routine to a place in the order the
  // requests before it left, so they go one after another.
  const unsent = useRef<{
    from: Routine[];
    to: Routine[];
    timer: ReturnType<typeof setTimeout>;
  } | null>(null);
  const sending = useRef({ count: 0, last: Promise.resolve(true) });

  const saveOrder = async (from: Routine[], to: Routine[], before: Promise<boolean>) => {
    let saved = false;
    try {
      // A move after a failed one was made on an order the server never had.
      const drop = (await before) && droppedRoutine(from, to);
      if (!drop) return false;
      await write.mutateAsync({
        path: `/api/routines/${drop.routine.id}/move`,
        method: 'POST',
        body: { position: drop.position },
      });
      saved = true;
      const ids = to.map((routine) => routine.id);
      client.setQueryData<{ routines: Routine[] }>(routinesKey, (current) =>
        current ? { ...current, routines: withGroupOrder(current.routines, ids) } : current,
      );
      setNotice({ kind: 'status', text: 'Saved the new order' });
      return true;
    } catch (error) {
      setNotice({
        kind: 'alert',
        text: `The new order was not saved, so it was put back. ${errorText(error)}`,
      });
      return false;
    } finally {
      sending.current.count -= 1;
      if (!saved && unsent.current) {
        clearTimeout(unsent.current.timer);
        unsent.current = null;
      }
      if (sending.current.count === 0) {
        // The next move starts afresh, also after a failure.
        sending.current.last = Promise.resolve(true);
        if (!unsent.current) setOrders([]);
        void client.invalidateQueries({ queryKey: routinesKey });
        void client.invalidateQueries({ queryKey: apiKey('/api/checklist') });
      }
    }
  };

  /** Sends the move that is waiting, if any. False when a move on its way failed. */
  const sendOrder = () => {
    const move = unsent.current;
    if (move) {
      clearTimeout(move.timer);
      unsent.current = null;
      sending.current.count += 1;
      sending.current.last = saveOrder(move.from, move.to, sending.current.last);
    }
    return sending.current.last;
  };

  /**
   * #549 The group goes from `shown` to `next`: on screen at once, and to the server once the order stays still. Moves
   * back to where the group was send nothing.
   */
  const reorder = (shown: Routine[], next: Routine[]) => {
    if (sameOrder(shown, next)) return;
    const waiting = unsent.current;
    // A second routine moved before the first was sent: one request holds one routine.
    if (waiting && !sameOrder(waiting.from, next) && !droppedRoutine(waiting.from, next))
      void sendOrder();
    const from = unsent.current?.from ?? shown;
    if (unsent.current) clearTimeout(unsent.current.timer);
    unsent.current = null;
    setNotice(null);
    const ids = next.map((routine) => routine.id);
    setOrders((current) => [
      ...current.filter((group) => !group.some((id) => ids.includes(id))),
      ids,
    ]);
    if (!sameOrder(from, next))
      unsent.current = {
        from,
        to: next,
        timer: setTimeout(() => void sendOrder(), orderSaveDelayMs),
      };
    else if (sending.current.count === 0) setOrders([]);
  };

  // Leaving the page must not lose a move that is still waiting.
  const sendOnLeave = useEffectEvent(() => void sendOrder());
  useEffect(() => {
    const leave = () => sendOnLeave();
    window.addEventListener('pagehide', leave);
    return () => {
      window.removeEventListener('pagehide', leave);
      leave();
    };
  }, []);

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
      // A move still on its way comes first. If it fails the list on screen changes back, so stop and say so.
      if (!(await sendOrder())) return false;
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
    // Sent only when it changed, so a rename leaves a category changed elsewhere alone.
    const category =
      editing.category === editing.openedIn
        ? undefined
        : dailyCategories.find((known) => known.key === editing.category);
    const ok = await run(
      () =>
        write.mutateAsync({
          path: `/api/routines/${editing.id}`,
          method: 'PATCH',
          body: { name, ...(category ? { category: category.key } : {}) },
        }),
      category
        ? `Moved the routine '${name}' to ${category.label}`
        : `Renamed the routine to '${name}'`,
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
    reorder,
    archive,
    restore,
    setDraft,
    setEditing,
    cancelEditing,
  };
}

export type RoutineList = ReturnType<typeof useRoutineList>;
