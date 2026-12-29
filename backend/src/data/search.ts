import type { Db } from './routines.js';

// The records the top bar search looks through. Routes validate the query and shape the answer.

const MAX_RESULTS = 20;

// Each branch: a sort time, a title, the screen path, a snippet and the text the words are looked up in.
// The path opens the page that shows the record (#541): the day in Records, the plan's tab, the routine's cadence page.
const BRANCHES = `
  SELECT updated_at AS recorded, 'd' || entry_date AS key,
         left(regexp_replace(body, '\\s+', ' ', 'g'), 80) AS title, '/records?date=' || entry_date AS path,
         'Diary · ' || entry_date AS snippet,
         concat_ws(' ', body, good_note, regret_note, tomorrow_note) AS haystack
    FROM diary_entries
  UNION ALL
  SELECT updated_at, 'p' || id, title,
         CASE horizon WHEN 'twelve_week' THEN '/twelve-week' ELSE '/plans?horizon=' || horizon || '&periodStart=' || period_start END,
         'Plan · ' || replace(horizon, '_', '-') || ' · ' || period_start,
         concat_ws(' ', title, description, review_note)
    FROM plans
  UNION ALL
  SELECT m.updated_at, 'm' || m.id, m.title, '/mandalarts/' || m.id, 'Mandalart',
         concat_ws(' ', m.title, (SELECT string_agg(c.text, ' ') FROM mandalart_cells c WHERE c.mandalart_id = m.id))
    FROM mandalarts m
  UNION ALL
  SELECT updated_at, 'r' || id, name,
         CASE cadence WHEN 'weekly' THEN '/weekly' WHEN 'four_week' THEN '/four-week'
                      WHEN 'twelve_week' THEN '/twelve-week' ELSE '/routines' END,
         'Routine · ' || replace(cadence, '_', '-'), name
    FROM routines WHERE archived_at IS NULL`;

export type SearchRow = { title: string; path: string; snippet: string };

/** Newest first, at most MAX_RESULTS; a record matches when every pattern (ILIKE) matches its text. */
export async function searchRecords(db: Db, patterns: string[]) {
  const { rows } = await db.query<SearchRow>(
    `SELECT title, path, snippet FROM (${BRANCHES}) AS records
      WHERE haystack ILIKE ALL ($1::text[])
      ORDER BY recorded DESC, key DESC LIMIT ${MAX_RESULTS}`,
    [patterns],
  );
  return rows;
}
