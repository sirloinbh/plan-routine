// The API's operation table. The document is built by the managed standard/openapi.ts from Zod schemas
// (z.toJSONSchema). `npm run openapi -w backend` writes docs/openapi.json; a test fails when it is out of date or
// when the table and the registered routes differ.
import { z } from 'zod/v4';

import { periodsQuery } from './app.js';
import { checkInput, checklistQuery, skipInput } from './check-routes.js';
import { backupFile } from './data/export-import.js';
import { diaryInput, diaryQuery } from './diary-routes.js';
import { importQuery } from './export-routes.js';
import { goalInput, reviewsInput, routineLinksInput } from './goal-routes.js';
import { mandalartCellsInput, mandalartTitleInput } from './mandalart-routes.js';
import { planInput, planPatchInput, planQuery } from './plan-routes.js';
import { projectInput } from './project-link-routes.js';
import {
  settingsInput,
  subscriptionInput,
  unsubscribeAllInput,
  unsubscribeInput,
} from './push-routes.js';
import { monthQuery } from './record-routes.js';
import * as schemas from './response-schemas.js';
import {
  amountInput,
  listQuery as routineListQuery,
  moveInput,
  projectLinkInput,
  renameInput,
  scheduleInput,
} from './routine-routes.js';
import { routineInput } from './routines.js';
import { searchQuery } from './search-routes.js';
import { levelOperations } from './standard/level.js';
import { buildOpenApi, type Operation } from './standard/openapi.js';
import { reviewInput, reviewQuery } from './weekly-review-routes.js';

// Every registered route must appear here exactly once (checked when building).
// Every route that reads an id, a date, a body or a query also answers 400 when validation fails.
export const operations: Record<string, Operation> = {
  'GET /api/health': {
    summary: 'Check the server and database connection',
    status: [200, 500],
    response: ['Health', schemas.healthAnswer],
    public: true,
  },
  'GET /api/me': {
    summary: 'Get the signed-in user',
    status: [200, 401, 503],
    response: ['Me', schemas.meAnswer],
  },
  'GET /api/me/summary': {
    summary: 'Count the signed-in user’s records for the account center',
    status: [200, 401, 503],
    response: ['MySummary', schemas.mySummaryAnswer],
  },
  'GET /api/settings': {
    summary:
      "Read the signed-in user's time zone, weight unit and currency (saved: false until they save)",
    status: [200],
    response: ['UserSettings', schemas.settingsAnswer],
  },
  'PUT /api/settings': {
    summary: "Save the signed-in user's time zone, weight unit and currency",
    status: [200, 400],
    response: ['UserSettings', schemas.settingsAnswer],
  },
  'GET /api/periods': {
    summary: 'Get the daily, weekly, four-week and twelve-week periods that hold a date',
    query: periodsQuery,
    status: [200, 400],
    response: ['Periods', schemas.periodsAnswer],
  },

  'GET /api/checklist': {
    summary:
      'Get the routines of one cadence with their checked state for the period holding a date; only today and the 7 days before it can be viewed',
    query: checklistQuery,
    status: [200, 400],
    response: ['Checklist', schemas.checklistAnswer],
  },
  'PUT /api/routines/:id/checks/:date': {
    params: { date: z.iso.date() },
    body: ['Check', checkInput],
    summary:
      'Check a routine for the period holding a date; repeating it changes nothing. A skipped period cannot be checked (409). Only today and the 7 days before it can change',
    status: [200, 400, 404, 409],
    response: ['CheckState', schemas.checkAnswer],
  },
  'DELETE /api/routines/:id/checks/:date': {
    params: { date: z.iso.date() },
    summary:
      'Uncheck a routine for the period holding a date; repeating it changes nothing. Only today and the 7 days before it can change',
    status: [200, 400, 404],
    response: ['CheckState', schemas.checkAnswer],
  },

  'PUT /api/routines/:id/skips/:date': {
    params: { date: z.iso.date() },
    body: ['Skip', skipInput],
    summary:
      'Skip a routine for the period holding a date, with an optional reason of up to 200 characters; repeating it replaces the reason. A checked period cannot be skipped (409). Only today and the 7 days before it can change',
    status: [200, 400, 404, 409],
    response: ['SkipState', schemas.skipAnswer],
  },
  'DELETE /api/routines/:id/skips/:date': {
    params: { date: z.iso.date() },
    summary:
      'Remove the skip of a routine for the period holding a date; repeating it changes nothing. Only today and the 7 days before it can change',
    status: [200, 400, 404],
    response: ['SkipState', schemas.skipAnswer],
  },

  'GET /api/diary': {
    summary:
      'Get the diary entry of a day (or null) with the daily routines of that day and whether each was checked',
    query: diaryQuery,
    status: [200, 400],
    response: ['DiaryDay', schemas.diaryDayAnswer],
  },
  'PUT /api/diary/:date': {
    params: { date: z.iso.date() },
    summary: 'Write the diary entry of a day, replacing the existing one; no future dates',
    body: ['DiaryEntry', diaryInput],
    status: [200, 400],
    response: ['SavedDiaryEntry', schemas.diaryEntryAnswer],
  },

  'GET /api/goals': {
    summary: 'List the twelve-week goals of the current period and of past periods',
    status: [200],
    response: ['GoalPeriods', schemas.goalsAnswer],
  },
  'POST /api/goals': {
    summary: 'Add a goal to the current twelve-week period',
    body: ['Goal', goalInput],
    status: [201, 400],
    response: ['SavedGoal', schemas.goalAnswer],
  },
  'PUT /api/goals/reviews': {
    summary:
      'Save the reviews of goals of ended periods, all or nothing; clearing both answers marks a goal as not reviewed',
    body: ['GoalReviews', reviewsInput],
    status: [200, 400, 404],
    response: ['ReviewedGoals', schemas.goalReviewsAnswer],
  },
  'PATCH /api/goals/:id': {
    summary: 'Rename a goal of the current period',
    body: ['Goal', goalInput],
    status: [200, 400, 404],
    response: ['SavedGoal', schemas.goalAnswer],
  },
  'PUT /api/goals/:id/routines': {
    summary:
      'Replace the routines linked to a goal of the current period; only active daily and weekly routines',
    body: ['GoalRoutineLinks', routineLinksInput],
    status: [200, 400, 404],
    response: ['GoalRoutines', schemas.goalRoutinesAnswer],
  },
  'DELETE /api/goals/:id': {
    summary: 'Delete a goal of the current period',
    status: [200, 400, 404],
    response: ['Deleted', schemas.deletedAnswer],
  },

  'GET /api/mandalarts': {
    summary: 'List Mandalarts with the number of filled cells, newest change first',
    status: [200],
    response: ['MandalartList', schemas.mandalartsAnswer],
  },
  'POST /api/mandalarts': {
    summary: 'Create a Mandalart with a title and 81 empty cells',
    body: ['MandalartTitle', mandalartTitleInput],
    status: [201, 400],
    response: ['Mandalart', schemas.mandalartAnswer],
  },
  'GET /api/mandalarts/:id': {
    summary:
      'Get a Mandalart with its full 9x9 grid: cells[block][position], block 4 position 4 is the main goal, block 4 holds the 8 sub-goals and the centre of each outer block repeats its sub-goal',
    status: [200, 400, 404],
    response: ['Mandalart', schemas.mandalartAnswer],
  },
  'PATCH /api/mandalarts/:id': {
    summary: 'Rename a Mandalart',
    body: ['MandalartTitle', mandalartTitleInput],
    status: [200, 400, 404],
    response: ['Mandalart', schemas.mandalartAnswer],
  },
  'PUT /api/mandalarts/:id/cells': {
    summary:
      'Replace the text of all 81 cells at once (empty text clears a cell); the server copies each sub-goal into the centre of its block',
    body: ['MandalartCells', mandalartCellsInput],
    status: [200, 400, 404],
    response: ['Mandalart', schemas.mandalartAnswer],
  },
  'DELETE /api/mandalarts/:id': {
    summary: 'Delete a Mandalart and its cells',
    status: [200, 400, 404],
    response: ['Deleted', schemas.deletedAnswer],
  },

  'GET /api/search': {
    summary:
      'Search diary entries, plans (12-week goals included), mandalarts and routines for every word of q (1-100 characters, ignoring case); at most 20 records, newest first; answers { results } of { title, href, kind, snippet }',
    query: searchQuery,
    status: [200, 400],
    response: ['SearchResults', schemas.searchAnswer],
  },
  'GET /api/plans': {
    summary:
      'List the plans of one horizon (week, twelve_week, year or decade) for the period holding a date, or the current period',
    query: planQuery,
    status: [200, 400],
    response: ['PlanList', schemas.plansAnswer],
  },
  'POST /api/plans': {
    summary:
      'Add a plan to a horizon; its period is the one holding periodStart, or the current period',
    body: ['Plan', planInput],
    status: [201, 400],
    response: ['SavedPlan', schemas.planAnswer],
  },
  'PATCH /api/plans/:id': {
    summary: 'Change the title, description, status or period of a plan; the horizon cannot change',
    body: ['PlanChange', planPatchInput],
    status: [200, 400, 404],
    response: ['SavedPlan', schemas.planAnswer],
  },
  'DELETE /api/plans/:id': {
    summary: 'Delete a plan',
    status: [200, 400, 404],
    response: ['Deleted', schemas.deletedAnswer],
  },

  'GET /api/project-links': {
    summary: 'List project links',
    status: [200],
    response: ['ProjectLinkList', schemas.projectLinksAnswer],
  },
  'POST /api/project-links': {
    summary: 'Add a project link; the URL is https:// or a private access address',
    body: ['ProjectLink', projectInput],
    status: [201, 400, 409],
    response: ['SavedProjectLink', schemas.projectLinkAnswer],
  },
  'DELETE /api/project-links/:id': {
    summary: 'Delete a project link; routines linked to it lose the link',
    status: [200, 400, 404],
    response: ['Deleted', schemas.deletedAnswer],
  },

  'GET /api/push/public-key': {
    summary:
      'Get the VAPID public key for PushManager.subscribe, or enabled false (publicKey null) while the server has no keys',
    status: [200],
    response: ['PushPublicKey', schemas.pushKeyAnswer],
  },
  'GET /api/push/settings': {
    summary:
      'Get the evening reminder setting (on or off, time in Asia/Seoul, default off at 21:00), whether the server can send pushes, and how many devices are subscribed',
    status: [200],
    response: ['ReminderStatus', schemas.reminderAnswer],
  },
  'PUT /api/push/settings': {
    summary: 'Set the evening reminder on or off and its time (HH:MM); sends the whole setting',
    body: ['ReminderSetting', settingsInput],
    status: [200, 400],
    response: ['ReminderStatus', schemas.reminderAnswer],
  },
  'PUT /api/push/subscription': {
    summary:
      "Subscribe a device: the browser's subscription JSON (endpoint and keys); the same endpoint again refreshes its keys. 409 while the server has no VAPID keys",
    body: ['PushSubscription', subscriptionInput],
    status: [200, 400, 409],
    response: ['PushSubscriptionState', schemas.subscriptionAnswer],
  },
  'DELETE /api/push/subscription': {
    summary: 'Unsubscribe a device by its endpoint; an unknown endpoint changes nothing',
    body: ['PushUnsubscribe', unsubscribeInput],
    status: [200, 400],
    response: ['PushSubscriptionState', schemas.subscriptionAnswer],
  },
  'DELETE /api/push/subscriptions': {
    summary:
      'Unsubscribe every device of the signed-in user, or every one but `except`; answers how many were removed',
    body: ['PushUnsubscribeAll', unsubscribeAllInput],
    status: [200, 400],
    response: ['PushUnsubscribed', schemas.unsubscribedAnswer],
  },
  'POST /api/push/test': {
    summary:
      'Send one test notification to every subscribed device now; answers how many were sent, removed as gone, and failed. 409 while the server has no VAPID keys or no device is subscribed',
    status: [200, 409],
    response: ['PushTestResult', schemas.pushTestAnswer],
  },

  'GET /api/records': {
    summary: 'Get the daily routine progress and diary marks of each day of a month',
    query: monthQuery,
    status: [200, 400],
    response: ['RecordMonth', schemas.recordMonthAnswer],
  },
  'GET /api/records/:date': {
    params: { date: z.iso.date() },
    summary: 'Get the daily routines, their checks and the diary entry of one past day',
    status: [200, 400],
    response: ['RecordDay', schemas.recordDayAnswer],
  },

  'GET /api/export': {
    summary:
      'Download every table (found at request time; migration bookkeeping and stored create answers left out), with the signed-in user’s rows of the per-user ones, as one versioned JSON file; real data, never cached',
    status: [200],
    response: ['Export', schemas.exportAnswer],
  },
  'POST /api/export/import': {
    body: ['ExportFile', backupFile],
    query: importQuery,
    summary:
      'Restore a file made by GET /api/export: replaces the signed-in user’s data in one transaction, and every restored row belongs to that user; a file with an unknown version, table or column, or rows the database refuses, changes nothing (400). A file that lacks tables, as an older export does, is refused with their names in `missingTables`; with `keepMissing=true` it is restored and those tables keep their current rows',
    status: [200, 400],
    response: ['ExportRestored', schemas.importAnswer],
  },
  'GET /api/export/checks.csv': {
    summary: 'Download the routine checks as UTF-8 CSV, formula-like cells neutralized',
    status: [200],
    produces: 'text/csv',
  },
  'GET /api/export/diary.csv': {
    summary: 'Download the diary entries and scores as UTF-8 CSV, formula-like cells neutralized',
    status: [200],
    produces: 'text/csv',
  },

  'GET /api/stats': {
    summary: 'Get routine achievement statistics, including archived routines',
    status: [200],
    response: ['Stats', schemas.statsAnswer],
  },
  'GET /api/stats/day-streak': {
    summary:
      'Get only the streak of days on which every daily routine was done, the same numbers as `dayStreak` in GET /api/stats',
    status: [200],
    response: [
      'DayStreak',
      z.object({ dayStreak: z.object({ current: z.number().int(), best: z.number().int() }) }),
    ],
  },

  'GET /api/mood-stats': {
    summary:
      'Get the weekly average mood and energy scores of the last 12 weeks next to the daily routine completion of the same weeks',
    status: [200],
    response: ['MoodStats', schemas.moodStatsAnswer],
  },
  'GET /api/weekly-review': {
    summary:
      'Get the completion rate of daily and weekly routines for a week, its most-missed routines and the two notes; the week is the one holding the date, this week when omitted',
    query: reviewQuery,
    status: [200, 400],
    response: ['WeeklyReview', schemas.weeklyReviewAnswer],
  },
  'PUT /api/weekly-review/:week': {
    params: { week: z.iso.date() },
    summary:
      'Save the notes of a week (its Sunday), replacing the existing ones; a blank note clears it; no weeks that have not started',
    body: ['WeeklyReviewNotes', reviewInput],
    status: [200, 400],
    response: ['SavedWeeklyReviewNotes', schemas.weeklyReviewNotesAnswer],
  },

  'GET /api/routines': {
    summary:
      'List active routines, or with archived=true the archived ones (last archived first), optionally of one cadence',
    query: routineListQuery,
    status: [200, 400],
    response: ['RoutineList', schemas.routinesAnswer],
  },
  'POST /api/routines': {
    summary:
      'Add a routine; a daily routine needs a category and other cadences take none. The first routine fixes the first-use date of four- and twelve-week periods',
    body: ['Routine', routineInput],
    status: [201, 400],
    response: ['SavedRoutine', schemas.routineAnswer],
  },
  'PATCH /api/routines/:id': {
    summary:
      'Rename an active routine; `category` moves a daily routine to the end of another category',
    body: ['RoutineRename', renameInput],
    status: [200, 400, 404],
    response: ['SavedRoutine', schemas.routineAnswer],
  },
  'POST /api/routines/:id/move': {
    summary:
      'Move a routine one place up or down within its group, or to a position in it (counted from 0; past the end means the last place); returns the group',
    body: ['RoutineMove', moveInput],
    status: [200, 400, 404],
    response: ['RoutineList', schemas.routinesAnswer],
  },
  'PUT /api/routines/:id/schedule': {
    summary:
      "Set the weekdays of a daily routine or the times per week of a weekly one; sends the whole schedule. It applies to the whole history. Switching a weekly routine between once a week and N times a week converts its checks (N to once: one check per week, on the week's first day, with the amounts added up) in one transaction and writes an audit entry",
    body: ['RoutineSchedule', scheduleInput],
    status: [200, 400, 404],
    response: ['SavedRoutine', schemas.routineAnswer],
  },
  'PUT /api/routines/:id/amount': {
    summary:
      'Set the unit and target amount of an active routine; sends the whole setting, so repeating it changes nothing. Amounts already recorded keep their numbers and are hidden while there is no unit',
    body: ['RoutineAmount', amountInput],
    status: [200, 400, 404],
    response: ['SavedRoutine', schemas.routineAnswer],
  },
  'PUT /api/routines/:id/project-link': {
    summary: 'Link a routine to a project, or clear the link with null',
    body: ['RoutineProjectLink', projectLinkInput],
    status: [200, 400, 404],
    response: ['SavedRoutine', schemas.routineAnswer],
  },
  'POST /api/routines/:id/archive': {
    summary: 'Archive a routine: it leaves the lists but its past checks stay',
    status: [200, 400, 404],
    response: ['SavedRoutine', schemas.routineAnswer],
  },
  'POST /api/routines/:id/restore': {
    summary:
      'Restore an archived routine (undo of archive): it returns at the end of its group and its past checks count again. 404 when it is missing or not archived',
    status: [200, 400, 404],
    response: ['SavedRoutine', schemas.routineAnswer],
  },
  // #392: the Level menu routes come with the central module (project-standards#1268).
  ...levelOperations,
};

const statusText: Record<number, string> = {
  200: 'Success',
  201: 'Created',
  400: 'Input validation failed, or the date or item is not allowed for this action',
  401: 'Sign-in required (no session from the shared sign-in)',
  404: 'No target',
  409: 'Duplicate',
  500: 'Server error',
  503: 'The shared sign-in service is unavailable or not configured',
};

export const document = buildOpenApi({
  title: 'Plan Routine API',
  description:
    'Dates are YYYY-MM-DD (Asia/Seoul). Ids are positive integers (numbers, up to 15 digits). Every error response is { error: English message }; a validation 400 also lists fields: [{ path, message }].',
  errorDescription: 'English error message',
  errorFields: true,
  operations,
  statusText,
});
