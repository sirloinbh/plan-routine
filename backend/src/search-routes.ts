import { Router } from 'express';
import type { Pool } from 'pg';
import { z } from 'zod/v4';

// The top bar search over this app's records (project-standards docs/directory-rules.md, "Content search").
// `GET /api/search?q=` answers { results } with at most 20 records, newest first: diary entries, plans,
// 12-week goals, mandalarts and routines. A record matches when every word of the query appears, ignoring case,
// in its text.

const MAX_RESULTS = 20;
const MAX_QUERY_LENGTH = 100;
const MAX_TITLE_LENGTH = 80;

const queryMessage = 'Search term must be 1 to 100 characters';
export const searchQuery = z.strictObject(
  {
    q: z
      .string({ error: queryMessage })
      .trim()
      .refine((value) => value.length >= 1 && value.length <= MAX_QUERY_LENGTH, queryMessage)
      .refine(
        (value) => !value.includes('\0'),
        'Search term contains a character that is not allowed',
      ),
  },
  {
    error: (issue) =>
      issue.code === 'unrecognized_keys'
        ? 'The search request contains an unknown filter'
        : queryMessage,
  },
);

/** One ILIKE pattern per word; a backslash, % and _ in a word match literally. */
export const wordPatterns = (query: string) =>
  query
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => `%${word.replace(/[\\%_]/g, '\\$&')}%`);

// Each branch: a sort time, a title, the screen path, a snippet and the text the words are looked up in.
// The diary opens on the day it is asked for, so an entry opens the diary page (today); the snippet names its date.
const BRANCHES = `
  SELECT updated_at AS recorded, 'd' || entry_date AS key,
         left(regexp_replace(body, '\\s+', ' ', 'g'), 80) AS title, '/diary' AS path,
         'Diary · ' || entry_date AS snippet,
         concat_ws(' ', body, good_note, regret_note, tomorrow_note) AS haystack
    FROM diary_entries
  UNION ALL
  SELECT updated_at, 'p' || id, title, '/plans',
         'Plan · ' || replace(horizon, '_', '-') || ' · ' || period_start,
         concat_ws(' ', title, description)
    FROM plans
  UNION ALL
  SELECT updated_at, 'g' || id, title, '/twelve-week', '12-week goal · ' || period_start,
         concat_ws(' ', title, review_note)
    FROM twelve_week_goals
  UNION ALL
  SELECT m.updated_at, 'm' || m.id, m.title, '/mandalarts/' || m.id, 'Mandalart',
         concat_ws(' ', m.title, (SELECT string_agg(c.text, ' ') FROM mandalart_cells c WHERE c.mandalart_id = m.id))
    FROM mandalarts m
  UNION ALL
  SELECT updated_at, 'r' || id, name, '/routines', 'Routine · ' || replace(cadence, '_', '-'), name
    FROM routines WHERE archived_at IS NULL`;

type Row = { title: string; path: string; snippet: string };

export function searchRoutes(pool: Pool) {
  const router = Router();
  router.get('/', async (req, res) => {
    const { q } = searchQuery.parse(req.query);
    const { rows } = await pool.query<Row>(
      `SELECT title, path, snippet FROM (${BRANCHES}) AS records
        WHERE haystack ILIKE ALL ($1::text[])
        ORDER BY recorded DESC, key DESC LIMIT ${MAX_RESULTS}`,
      [wordPatterns(q)],
    );
    res.json({
      results: rows.map((row) => ({
        title:
          row.title.length > MAX_TITLE_LENGTH
            ? `${row.title.slice(0, MAX_TITLE_LENGTH - 1)}…`
            : row.title,
        href: row.path,
        kind: 'content',
        snippet: row.snippet,
      })),
    });
  });
  return router;
}
