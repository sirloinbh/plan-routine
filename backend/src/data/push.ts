import { dailyRoutineOn } from './day-records.js';
import type { Db } from './routines.js';
import { onlyRow } from './rows.js';

// Queries for the push reminder: its settings in app_settings, the subscription count and the daily "already handled"
// marker. Routes and the scheduler decide what to do; the SQL lives here.

export const reminderOnKey = 'reminder_on';
export const reminderTimeKey = 'reminder_time';
const lastSentKey = 'reminder_last_sent';

/** The stored value of each setting key given, as key/value rows (a key never written has no row). */
export async function readSettingRows(db: Db, keys: string[]) {
  const { rows } = await db.query<{ key: string; value: string }>(
    'SELECT key, value FROM app_settings WHERE key = ANY($1::text[])',
    [keys],
  );
  return rows;
}

export async function writeReminderRows(db: Db, on: boolean, time: string) {
  await db.query(
    `INSERT INTO app_settings (key, value) VALUES ($1, $2), ($3, $4)
     ON CONFLICT (user_id, key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
    [reminderOnKey, String(on), reminderTimeKey, time],
  );
}

export async function countSubscriptions(db: Db) {
  const { rows } = await db.query<{ n: number }>(
    'SELECT count(*)::int AS n FROM push_subscriptions',
  );
  return onlyRow(rows).n;
}

// One statement: a new endpoint is added only below the limit, a known one always refreshes its keys. False when the
// limit refused a new endpoint.
export async function upsertSubscription(
  db: Db,
  input: { endpoint: string; p256dh: string; auth: string },
  limit: number,
) {
  const { rowCount } = await db.query(
    `INSERT INTO push_subscriptions (endpoint, p256dh, auth)
     SELECT $1, $2, $3
     WHERE EXISTS (SELECT 1 FROM push_subscriptions WHERE endpoint = $1)
        OR (SELECT count(*) FROM push_subscriptions) < $4
     ON CONFLICT (user_id, endpoint) DO UPDATE SET p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth, updated_at = now()`,
    [input.endpoint, input.p256dh, input.auth, limit],
  );
  return rowCount !== 0;
}

/** Today's daily routines that are due, not checked and not skipped (a skipped one is not "unchecked"), in list order. */
export async function listUncheckedNames(db: Db, today: string) {
  const { rows } = await db.query<{ name: string }>(
    `SELECT routines.name FROM routines
     WHERE ${dailyRoutineOn('routines', '$1::date')}
       AND NOT EXISTS (
         SELECT 1 FROM routine_checks
         WHERE routine_checks.routine_id = routines.id AND routine_checks.period_start = $1::date
       )
       AND NOT EXISTS (
         SELECT 1 FROM routine_skips
         WHERE routine_skips.routine_id = routines.id AND routine_skips.period_start = $1::date
       )
     ORDER BY routines.category, routines.sort_order, routines.id`,
    [today],
  );
  return rows.map((row) => row.name);
}

export async function lastSentDay(db: Db) {
  const { rows } = await db.query<{ value: string }>(
    'SELECT value FROM app_settings WHERE key = $1',
    [lastSentKey],
  );
  return rows[0]?.value;
}

// The row only changes when the day differs, so exactly one caller gets true.
export async function claimDay(db: Db, today: string) {
  const claimed = await db.query(
    `INSERT INTO app_settings (key, value) VALUES ($1, $2)
     ON CONFLICT (user_id, key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()
     WHERE app_settings.value <> EXCLUDED.value
     RETURNING value`,
    [lastSentKey, today],
  );
  return claimed.rows[0] !== undefined;
}
