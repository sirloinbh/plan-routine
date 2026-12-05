import { Router } from 'express';
import type { Pool } from 'pg';
import { z } from 'zod/v4';

import { searchRecords } from './data/search.js';

// The top bar search over this app's records (project-standards docs/directory-rules.md, "Content search").
// `GET /api/search?q=` answers { results } with at most 20 records, newest first: diary entries, plans
// (12-week goals are plans), mandalarts and routines. A record matches when every word of the query appears, ignoring case,
// in its text.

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

export function searchRoutes(pool: Pool) {
  const router = Router();
  router.get('/', async (req, res) => {
    const { q } = searchQuery.parse(req.query);
    const rows = await searchRecords(pool, wordPatterns(q));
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
