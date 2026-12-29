import { SortableList } from './components/sortable/sortable';
import { ToggleChips } from './components/toggle-chips/toggle-chips';
import { SwipeToDelete } from './components/touch-actions/swipe-to-delete';
import { Button } from './components/ui/button';
import { Combobox } from './components/ui/combobox';
import { Input } from './components/ui/input';
import { NativeSelect } from './components/ui/native-select';
import { Notice } from './components/ui/notice';
import { NumberInput } from './components/ui/number-input';
import { Spinner } from './components/ui/spinner';
import { usedValues } from './lib/used-values';
import { dailyCategories } from './routine-groups';
import { amountText, fullWeekdayNames, scheduleText, weekdayNames } from './routine-schedule';
import type { Routine } from './routines';
import { noSchedule, type RoutineList, type RoutineNotice } from './use-routine-list';

// #413 Weekdays as chips and counts as steppers. A chip reads "Mon" and is spoken as the full day name.
const dayOptions = weekdayNames.map((day, index) => ({
  value: String(index),
  label: (
    <>
      <span aria-hidden>{day}</span>
      <span className="sr-only">{fullWeekdayNames[index]}</span>
    </>
  ),
}));

function WeekdayChips({
  label,
  days,
  onChange,
}: {
  label: string;
  days: number[];
  onChange: (days: number[]) => void;
}) {
  return (
    <ToggleChips
      type="multiple"
      aria-label={label}
      options={dayOptions}
      value={days.map(String)}
      onValueChange={(values) => onChange(values.map(Number).sort((a, b) => a - b))}
      className="gap-1"
    />
  );
}

// Once a week is 1 (stored as no count); 2 to 7 are several times a week.
function TimesPerWeek({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number | null;
  onChange: (value: number | null) => void;
}) {
  return (
    <NumberInput
      label={label}
      value={String(value ?? 1)}
      min={1}
      max={7}
      className="w-40"
      onValueChange={(text) => {
        const count = Number(text);
        if (/^\d+$/.test(text) && count >= 1 && count <= 7) onChange(count === 1 ? null : count);
      }}
    />
  );
}

// A phone or tablet: the primary pointer is a finger, so rows swipe instead of showing an Archive button.
const onTouchScreen = () =>
  typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;

/** The routine screens' own message state shown through the shared Notice (#1460). */
export function RoutineNotices({ notice }: { notice: RoutineNotice }) {
  return (
    <Notice
      notice={
        notice
          ? { kind: notice.kind === 'alert' ? 'error' : 'status', text: notice.text }
          : undefined
      }
    />
  );
}

/** Units already used on this cadence's routines, then a few common ones, to pick from (#330). */
const unitChoices = (list: RoutineList) =>
  usedValues(list.routines?.map((routine) => routine.unit) ?? [], ['pages', 'minutes', 'times']);

export function RoutineItems({
  list,
  routines,
  draftKey,
}: {
  list: RoutineList;
  routines: Routine[];
  draftKey: string;
}) {
  const { editing, busy, projects } = list;
  const touch = onTouchScreen();
  const units = unitChoices(list);
  const archive = (routine: Routine, index: number) =>
    void list.archive(
      routine,
      [routines[index + 1], routines[index - 1]].flatMap((neighbour) =>
        neighbour ? [neighbour.id] : [],
      ),
      draftKey,
    );
  return (
    // #413 Drag a routine by its grip, or move it with the keyboard from the grip; Up and Down stay as buttons. The new
    // order shows at once and is saved as one request with the new place (#549).
    <SortableList
      label="Routines"
      items={routines}
      getId={(routine) => String(routine.id)}
      getLabel={(routine) => routine.name}
      onChange={(next) => list.reorder(routines, next)}
      renderItem={(routine) => {
        const index = routines.findIndex((item) => item.id === routine.id);
        const row = (
          <div className="flex flex-wrap items-center gap-2 py-1">
            {editing?.id === routine.id ? (
              <form
                className="flex w-full flex-wrap gap-2"
                aria-label={`Rename ${routine.name}`}
                onSubmit={(event) => {
                  event.preventDefault();
                  void list.rename(draftKey);
                }}
              >
                <Input
                  className="min-w-0 flex-1"
                  aria-label={`New name for ${routine.name}`}
                  data-focus-key="rename-input"
                  // eslint-disable-next-line jsx-a11y-x/no-autofocus -- the rename field opens on a click, so focus follows that action.
                  autoFocus
                  value={editing.name}
                  maxLength={100}
                  onChange={(event) => list.setEditing({ ...editing, name: event.target.value })}
                />
                {routine.cadence === 'daily' && (
                  <NativeSelect
                    aria-label={`Category of ${routine.name}`}
                    value={editing.category ?? ''}
                    onChange={(event) =>
                      list.setEditing({ ...editing, category: event.target.value })
                    }
                  >
                    {dailyCategories.map((category) => (
                      <option key={category.key} value={category.key}>
                        {category.label}
                      </option>
                    ))}
                  </NativeSelect>
                )}
                <Button type="submit" disabled={busy}>
                  {list.pending === 'rename' && <Spinner size="sm" label="Saving" />}
                  Save
                </Button>
                <Button type="button" variant="ghost" onClick={list.cancelEditing}>
                  Cancel
                </Button>
              </form>
            ) : (
              <>
                <span className="min-w-0 flex-1 basis-48 text-body break-words">
                  {routine.name}
                  {[scheduleText(routine), amountText(routine)].filter(Boolean).length > 0 && (
                    <span className="block text-body-sm text-muted-foreground">
                      {[scheduleText(routine), amountText(routine)].filter(Boolean).join(' · ')}
                    </span>
                  )}
                </span>
                <span className="flex flex-wrap gap-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    aria-label={`Move ${routine.name} up`}
                    data-focus-key={`up-${routine.id}`}
                    disabled={busy || index === 0}
                    onClick={() => void list.move(routine, 'up', draftKey)}
                  >
                    Up
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    aria-label={`Move ${routine.name} down`}
                    data-focus-key={`down-${routine.id}`}
                    disabled={busy || index === routines.length - 1}
                    onClick={() => void list.move(routine, 'down', draftKey)}
                  >
                    Down
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    aria-label={`Rename ${routine.name}`}
                    data-focus-key={`edit-${routine.id}`}
                    disabled={busy}
                    onClick={() => {
                      list.setAmountEditing(null);
                      list.setScheduleEditing(null);
                      list.setEditing({
                        id: routine.id,
                        name: routine.name,
                        category: routine.category,
                        openedIn: routine.category,
                      });
                    }}
                  >
                    Rename
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    aria-label={`Set the amount of ${routine.name}`}
                    data-focus-key={`amount-${routine.id}`}
                    disabled={busy}
                    onClick={() => {
                      list.setScheduleEditing(null);
                      list.startAmountEditing(routine);
                    }}
                  >
                    Amount
                  </Button>
                  {routine.cadence !== 'four_week' && routine.cadence !== 'twelve_week' && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      aria-label={`Set the schedule of ${routine.name}`}
                      data-focus-key={`schedule-${routine.id}`}
                      disabled={busy}
                      onClick={() => list.startScheduleEditing(routine)}
                    >
                      Schedule
                    </Button>
                  )}
                  {!touch && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      aria-label={`Archive ${routine.name}`}
                      disabled={busy}
                      onClick={() => archive(routine, index)}
                    >
                      {list.pending === `archive:${routine.id}` && (
                        <Spinner size="sm" label="Working" />
                      )}
                      Archive
                    </Button>
                  )}
                </span>
                {list.scheduleEditing?.id === routine.id && (
                  <form
                    className="flex w-full flex-wrap items-center gap-2"
                    aria-label={`Schedule of ${routine.name}`}
                    onSubmit={(event) => {
                      event.preventDefault();
                      void list.saveSchedule(routine);
                    }}
                  >
                    {routine.cadence === 'daily' ? (
                      <fieldset className="flex w-full flex-wrap items-center gap-1">
                        <legend className="sr-only">{`Days of the week for ${routine.name}`}</legend>
                        <WeekdayChips
                          label={`Days of the week for ${routine.name}`}
                          days={list.scheduleEditing.weekdays}
                          onChange={(weekdays) =>
                            list.scheduleEditing &&
                            list.setScheduleEditing({ ...list.scheduleEditing, weekdays })
                          }
                        />
                        <span className="w-full text-caption text-muted-foreground">
                          {list.scheduleEditing.weekdays.length === 0
                            ? 'Every day unless you choose days'
                            : ''}
                        </span>
                      </fieldset>
                    ) : (
                      <div className="flex items-center gap-2 text-body-sm text-muted-foreground">
                        How often
                        <TimesPerWeek
                          label={`Times per week for ${routine.name}`}
                          value={list.scheduleEditing.timesPerWeek}
                          onChange={(timesPerWeek) =>
                            list.scheduleEditing &&
                            list.setScheduleEditing({ ...list.scheduleEditing, timesPerWeek })
                          }
                        />
                        times a week
                      </div>
                    )}
                    <Button type="submit" disabled={busy}>
                      {list.pending === 'schedule' && <Spinner size="sm" label="Saving" />}
                      Save
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      onClick={() => {
                        list.setScheduleEditing(null);
                      }}
                    >
                      Cancel
                    </Button>
                    <p className="w-full text-caption text-muted-foreground">
                      The new schedule applies to the whole history, so past days and weeks are
                      counted with it.
                      {routine.cadence === 'weekly' &&
                        ' Switching between once a week and several times a week converts your checks, and the day each check was made is lost.'}
                    </p>
                  </form>
                )}
                {list.amountEditing?.id === routine.id && (
                  <form
                    className="flex w-full flex-wrap items-center gap-2"
                    aria-label={`Amount of ${routine.name}`}
                    onSubmit={(event) => {
                      event.preventDefault();
                      void list.saveAmount(routine);
                    }}
                  >
                    <Combobox
                      className="w-32"
                      aria-label={`Unit for ${routine.name}`}
                      maxLength={20}
                      autoComplete="off"
                      value={list.amountEditing.unit}
                      onValueChange={(unit) =>
                        list.amountEditing && list.setAmountEditing({ ...list.amountEditing, unit })
                      }
                      options={units}
                      listLabel="Units already used"
                    />
                    {list.amountEditing.unit.trim() && (
                      <NumberInput
                        className="w-44"
                        inputMode="decimal"
                        min={0}
                        label={`Target amount for ${routine.name}`}
                        value={list.amountEditing.target}
                        onValueChange={(target) =>
                          list.amountEditing &&
                          list.setAmountEditing({ ...list.amountEditing, target })
                        }
                      />
                    )}
                    <Button type="submit" disabled={busy}>
                      {list.pending === 'amount' && <Spinner size="sm" label="Saving" />}
                      Save
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      onClick={() => {
                        list.setAmountEditing(null);
                      }}
                    >
                      Cancel
                    </Button>
                    <p className="w-full text-caption text-muted-foreground">
                      Amounts already recorded keep their numbers and show the new unit. Removing
                      the unit hides them; adding one again shows them.
                    </p>
                  </form>
                )}
                {projects.length > 0 && (
                  <label className="flex w-full min-w-0 items-center gap-2 text-body-sm text-muted-foreground">
                    Link
                    <NativeSelect
                      aria-label={`Project to link to ${routine.name}`}
                      data-focus-key={`link-${routine.id}`}
                      disabled={busy}
                      value={routine.projectLinkId ?? ''}
                      onChange={(event) =>
                        void list.setProjectLink(
                          routine,
                          event.target.value ? Number(event.target.value) : null,
                        )
                      }
                    >
                      <option value="">None</option>
                      {projects.map((project) => (
                        <option key={project.id} value={project.id}>
                          {project.name}
                        </option>
                      ))}
                    </NativeSelect>
                  </label>
                )}
              </>
            )}
          </div>
        );
        // #413 On a phone the row swipes open to Archive; the toast that follows can undo it.
        return touch && editing?.id !== routine.id ? (
          <SwipeToDelete
            deleteLabel="Archive"
            itemLabel={routine.name}
            onDelete={() => archive(routine, index)}
          >
            {row}
          </SwipeToDelete>
        ) : (
          row
        );
      }}
    />
  );
}

export function RoutineAddForm({
  list,
  draftKey,
  addLabel,
  addedTo,
  category,
  cadence,
}: {
  list: RoutineList;
  draftKey: string;
  /** The full phrase for the form, such as "Add an exercise routine". */
  addLabel: string;
  /** Where the new routine went, for the confirmation, such as "Exercise". */
  addedTo: string;
  category?: string;
  /** `weekly` adds the times-per-week choice. */
  cadence?: string;
}) {
  const schedule = list.schedules[draftKey] ?? noSchedule;
  const units = unitChoices(list);
  return (
    <form
      className="flex flex-wrap gap-2"
      aria-label={addLabel}
      onSubmit={(event) => {
        event.preventDefault();
        void list.add(draftKey, addedTo, category);
      }}
    >
      <Input
        className="min-w-0 flex-1"
        aria-label={addLabel.replace(/^Add (an?) /, 'New ') + ' name'}
        data-focus-key={`add-${draftKey}`}
        value={list.drafts[draftKey] ?? ''}
        maxLength={100}
        onChange={(event) => list.setDraft(draftKey, event.target.value)}
      />
      <Button type="submit" disabled={list.busy}>
        {list.pending === `add:${draftKey}` && <Spinner size="sm" label="Saving" />}
        Add
      </Button>
      {category && (
        <fieldset className="flex w-full flex-wrap items-center gap-1">
          <legend className="sr-only">{`Days of the week for the new ${addedTo} routine`}</legend>
          <span aria-hidden className="mr-1 text-body-sm text-muted-foreground">
            Days
          </span>
          <WeekdayChips
            label={`Days of the week for the new ${addedTo} routine`}
            days={schedule.weekdays}
            onChange={(weekdays) => list.setSchedule(draftKey, { ...schedule, weekdays })}
          />
          <span className="w-full text-caption text-muted-foreground">
            {schedule.weekdays.length === 0 ? 'Every day unless you choose days' : ''}
          </span>
        </fieldset>
      )}
      <fieldset className="flex w-full flex-wrap items-center gap-2">
        <legend className="sr-only">Amount to record (optional)</legend>
        <span aria-hidden className="text-body-sm text-muted-foreground">
          Amount
        </span>
        <Combobox
          className="w-28"
          aria-label={`Unit for the new ${addedTo} routine (optional)`}
          maxLength={20}
          autoComplete="off"
          value={schedule.unit}
          onValueChange={(unit) => list.setSchedule(draftKey, { ...schedule, unit })}
          options={units}
          listLabel="Units already used"
        />
        {schedule.unit.trim() && (
          <NumberInput
            className="w-44"
            inputMode="decimal"
            min={0}
            label={`Target amount for the new ${addedTo} routine (optional)`}
            value={schedule.target}
            onValueChange={(target) => list.setSchedule(draftKey, { ...schedule, target })}
          />
        )}
      </fieldset>
      {cadence === 'weekly' && (
        <div className="flex w-full items-center gap-2 text-body-sm text-muted-foreground">
          How often
          <TimesPerWeek
            label="Times per week for the new weekly routine"
            value={schedule.timesPerWeek}
            onChange={(timesPerWeek) => list.setSchedule(draftKey, { ...schedule, timesPerWeek })}
          />
          times a week
        </div>
      )}
    </form>
  );
}
