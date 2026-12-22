// The AI tools of Plan Routine (project-standards#711, ADR-0017). shared-ai lists and calls them over /internal/tools;
// standard/tools.ts checks the signed call, the scope, and writes the audit row.
import { z } from 'zod/v4';

import { type Db, listQuery, listRoutines } from './routine-routes.js';
import { scheduleItems, scheduleRange } from './schedule-items.js';
import { serviceDate } from './standard/http.js';
import { defineTool } from './standard/tools.js';
import { todaySummary } from './today-summary.js';

// A tool never returns the whole list at once.
const listInput = listQuery.extend({ limit: z.int().min(1).max(200).default(50) });

export const tools = [
  defineTool({
    name: 'today_summary',
    description:
      "Today's figures of this app for the home screen: a headline, up to 4 label/value pairs, whether anything was recorded, and the app path to open. Counts only; no names, titles or notes.",
    input: z.object({ date: z.iso.date().optional() }),
    access: 'read',
    action: 'read',
    entity: 'summary',
    run: async ({ date }, { db }: { db: Db }) => ({
      result: await todaySummary(db, date ?? serviceDate()),
    }),
  }),
  defineTool({
    name: 'schedule_items',
    description:
      'Routines due between two Asia/Seoul dates (YYYY-MM-DD, at most 62 days), in date order: daily ones on their weekdays, the others once per period, with done or skipped. Titles are routine names; no skip reasons.',
    input: scheduleRange,
    access: 'read',
    action: 'read',
    entity: 'schedule',
    run: async (range, { db }: { db: Db }) => ({ result: await scheduleItems(db, range) }),
  }),
  defineTool({
    name: 'list_routines',
    description:
      'List the active routines (at most 200, default 50), grouped by cadence (daily, weekly, four_week, twelve_week) then category, in the order shown in the app. Optionally only one cadence.',
    input: listInput,
    access: 'read',
    action: 'read',
    entity: 'routine',
    run: async ({ cadence, limit }, { db }: { db: Db }) => ({
      result: await listRoutines(db, cadence, limit),
    }),
  }),
];
