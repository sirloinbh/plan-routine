import { listMonthDays } from './records.js';
import type { Db } from './routines.js';
import { onlyRow } from './rows.js';

/**
 * How many daily routines count on `date` and how many of them are checked. It is the records page's own query, so the
 * home screen and the app agree on days a routine does not run, skipped routines and past dates (#527).
 */
export async function dailyFigures(db: Db, date: string) {
  const { total, checked } = onlyRow(await listMonthDays(db, date, date));
  return { total, checked };
}
