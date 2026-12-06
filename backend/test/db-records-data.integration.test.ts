import assert from 'node:assert/strict';
import { test } from 'node:test';

import { findDiaryEntry, listDiaryRoutines, saveDiaryEntry } from '../src/data/diary.js';
import { findDayDiary, listDayRoutines, listMonthDays } from '../src/data/records.js';
import { insertRoutine } from '../src/data/routines.js';
import {
  findReviewNotes,
  listReviewRoutines,
  listWeekChecks,
  saveReviewNotes,
} from '../src/data/weekly-review.js';
import { anchorSettingKey } from '../src/routines.js';
import { url, withClient } from './db-helpers.js';
import { must } from './must.js';

// A day and a week far from any real data. 2091-03-04 is a Sunday.
const day = '2091-03-04';
const week = '2091-03-04';

// The data functions run against a real database without Express.
test(
  'diary, records and weekly review data functions read and write against a real database',
  { skip: !url, timeout: 30_000 },
  () =>
    withClient(async (_client, pool) => {
      let id = 0;
      try {
        const routine = await insertRoutine(pool, {
          name: 'Data records',
          cadence: 'daily',
          category: 'care',
          anchorKey: anchorSettingKey,
          anchorDate: day,
          weekdays: null,
          timesPerWeek: null,
          unit: null,
          targetAmount: null,
        });
        id = routine.id;
        await pool.query(
          'INSERT INTO routine_checks (routine_id, period_start) VALUES ($1, $2::date)',
          [id, day],
        );

        const empty = { body: null, goodNote: null, regretNote: null, tomorrowNote: null };
        assert.equal(await findDiaryEntry(pool, day), undefined);
        // Saving twice keeps one entry with the later values.
        await saveDiaryEntry(pool, day, { ...empty, body: 'First', mood: 3, energy: 2 });
        const saved = await saveDiaryEntry(pool, day, {
          ...empty,
          body: 'Second',
          mood: 4,
          energy: null,
        });
        assert.deepEqual([saved.body, saved.mood, saved.energy], ['Second', 4, null]);
        assert.equal((await findDayDiary(pool, day))?.body, 'Second');

        const mine = <T extends { id: number }>(rows: T[]) => rows.find((row) => row.id === id);
        assert.equal(mine(await listDiaryRoutines(pool, day))?.checked, true);
        assert.equal(mine(await listDayRoutines(pool, day))?.checked, true);
        // The routine was created today, so a day long before it does not list it.
        assert.equal(mine(await listDayRoutines(pool, '2001-01-01')), undefined);

        const days = await listMonthDays(pool, day, '2091-03-05');
        assert.equal(days.length, 2);
        assert.equal(must(days[0]).hasDiary, true);
        assert.equal(must(days[1]).hasDiary, false);

        assert.equal(await findReviewNotes(pool, week), undefined);
        await saveReviewNotes(pool, week, { wentWell: 'A', toChange: null });
        const notes = await saveReviewNotes(pool, week, { wentWell: 'B', toChange: 'C' });
        assert.deepEqual(notes, { wentWell: 'B', toChange: 'C' });
        assert.ok(mine(await listReviewRoutines(pool)));
        assert.equal((await listWeekChecks(pool, week, '2091-03-10')).length, 1);
      } finally {
        await pool.query('DELETE FROM diary_entries WHERE entry_date = $1', [day]);
        await pool.query('DELETE FROM weekly_reviews WHERE week_start = $1', [week]);
        if (id) await pool.query('DELETE FROM routine_checks WHERE routine_id = $1', [id]);
        if (id) await pool.query('DELETE FROM routines WHERE id = $1', [id]);
      }
    }),
);
