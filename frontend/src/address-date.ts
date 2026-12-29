import { serviceToday } from './lib/format';

/** The first day Records and the Diary have (the server refuses earlier ones). */
export const firstRecordDay = '2000-01-01';

/** `date` if it is a real YYYY-MM-DD date that can have records: 2000-01-01 to today by this device's clock. */
export function recordDay(date: string | null) {
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  // An impossible day such as 02-30 rolls over, so it no longer reads back as the same date.
  const parsed = new Date(`${date}T00:00:00Z`);
  const real = !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date;
  return real && date >= firstRecordDay && date <= serviceToday() ? date : null;
}

/** The day in ?date=YYYY-MM-DD. */
export const dateFromAddress = (search: string) =>
  recordDay(new URLSearchParams(search).get('date'));

/** The address of one day on the Diary page. */
export const diaryDayPath = (date: string) => `/diary?date=${date}`;
