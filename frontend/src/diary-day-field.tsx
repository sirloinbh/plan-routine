import { useState } from 'react';

import { firstRecordDay } from './address-date';
import { DateField } from './components/ui/date-field';
import { isDate } from './components/ui/date-fields';

/** #545 Opens any day of the diary, typed or picked from the calendar. */
export function DiaryDayField({
  date,
  today,
  onPick,
}: {
  date: string;
  today: string;
  onPick: (date: string) => void;
}) {
  // What is typed so far. Only a whole day that can have an entry opens; leaving the field shows the open day again.
  const [draft, setDraft] = useState<string | null>(null);
  const opens = (day: string) => isDate(day) && day >= firstRecordDay && day <= today;
  return (
    <DateField
      label="Go to date"
      required
      className="w-44"
      min={firstRecordDay}
      max={today}
      today={today}
      aria-invalid={(draft !== null && isDate(draft) && !opens(draft)) || undefined}
      value={draft ?? date}
      onValueChange={(next) => {
        if (!opens(next)) {
          setDraft(next);
          return;
        }
        setDraft(null);
        if (next !== date) onPick(next);
      }}
      onBlur={() => setDraft(null)}
    />
  );
}
