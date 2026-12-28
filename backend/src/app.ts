import { meHandler } from '@sirloinbh/auth-client';
import express from 'express';
import type { Pool } from 'pg';
import { types } from 'pg';
import { z } from 'zod/v4';

import { tools } from './ai-tools.js';
import { checkRoutes } from './check-routes.js';
import { diaryRoutes } from './diary-routes.js';
import { exportImportRoute, exportRoutes } from './export-routes.js';
import { goalRoutes } from './goal-routes.js';
import { mandalartRoutes } from './mandalart-routes.js';
import { moodStatsRoutes } from './mood-stats-routes.js';
import { calendarDate, periodsFor } from './periods.js';
import { planRoutes } from './plan-routes.js';
import { projectLinkRoutes } from './project-link-routes.js';
import { pushRoutes } from './push-routes.js';
import { recordRoutes } from './record-routes.js';
import { routineRoutes } from './routine-routes.js';
import { routineAnchorDate } from './routines.js';
import { searchRoutes } from './search-routes.js';
import { setInt8Parser } from './standard/db.js';
import { appCommit } from './standard/health.js';
import { createErrorHandler, notFound, requestLog, serviceDate } from './standard/http.js';
import { idempotent } from './standard/idempotency.js';
import { registerLevelRoutes } from './standard/level.js';
import { registerMeSummary } from './standard/me-summary.js';
import { apiRateLimit } from './standard/rate-limit.js';
import { registerToolRoutes } from './standard/tools.js';
import { settingsHandlers } from './standard/user-settings.js';
import type { SendPush, VapidConfig } from './standard/web-push.js';
import { statsRoutes } from './stats-routes.js';
import { type Access, scopedPool, toolsAsCaller, userScope } from './user-scope.js';
import { weeklyReviewRoutes } from './weekly-review-routes.js';

// DATE columns stay YYYY-MM-DD strings so the service time zone never shifts them.
types.setTypeParser(1082, (value) => value);
// BIGINT ids come back as numbers, and a value above 2^53 throws instead of rounding (ADR-0025).
setInt8Parser(types);

export const periodsQuery = z.object({ date: calendarDate.optional() });

export function createApp(
  basePool: Pool,
  options: {
    today?: (() => string) | undefined;
    auth?: express.RequestHandler | undefined;
    // Who may use the API while the database does not keep users apart (#399); see user-scope.ts. Unset: everyone.
    access?: Access | undefined;
    toolsPublicKey?: string | undefined;
    // The token shared-auth sends to read a user's summary (#1600). None: only the signed-in route exists.
    meSummaryToken?: string | undefined;
    /** The VAPID keys of Web Push (#308); without them the reminder endpoints answer "not set up". */
    vapid?: VapidConfig | undefined;
    /** Sends one push (#323 test button); set together with `vapid`. */
    sendPush?: SendPush | undefined;
  } = {},
) {
  // With the sign-in on, every request's queries run as the signed-in user (#399). Jobs started outside the app
  // and a local run without sign-in use the plain pool.
  const pool = options.auth ? scopedPool(basePool) : basePool;
  const today = options.today ?? (() => serviceDate());
  const app = express();
  app.disable('x-powered-by');
  // project-standards#552: a request ID and one JSON log line for every request, a 401 included.
  app.use(requestLog);
  apiRateLimit(app);
  // #126: the shared sign-in guards every /api route except /api/health, before any route registers.
  if (options.auth) {
    app.use('/api', options.auth);
    app.use('/api', userScope(options.access));
  }
  app.get('/api/me', meHandler);
  // A restore carries a whole export, so it has its own larger limit and is mounted before the 256kb parser.
  app.use('/api/export/import', exportImportRoute(pool));
  app.use(express.json({ limit: '256kb' }));
  app.get('/api/health', async (_req, res) => {
    await pool.query('SELECT 1');
    res.json({ ok: true, service: 'plan-routine', today: today(), commit: appCommit() });
  });
  app.get('/api/periods', async (req, res) => {
    const { date } = periodsQuery.parse(req.query);
    const current = today();
    const anchorDate = await routineAnchorDate(pool, current);
    const target = date ?? current;
    res.json({ date: target, anchorDate, periods: periodsFor(target, anchorDate) });
  });
  app.use('/api', checkRoutes(pool, today));
  app.use('/api/diary', diaryRoutes(pool, today));
  app.use('/api/export', exportRoutes(pool, today));
  // The create routes take an Idempotency-Key (#405): a repeated key answers with the first result.
  const once = idempotent(pool);
  app.use('/api/goals', once, goalRoutes(pool, today));
  app.use('/api/mandalarts', once, mandalartRoutes(pool));
  app.use('/api/mood-stats', moodStatsRoutes(pool, today));
  app.use('/api/plans', once, planRoutes(pool, today));
  app.use('/api/project-links', once, projectLinkRoutes(pool));
  app.use('/api/push', pushRoutes(pool, options.vapid, options.sendPush));
  app.use('/api/records', recordRoutes(pool, today));
  app.use('/api/stats', statsRoutes(pool, today));
  app.use('/api/routines', once, routineRoutes(pool, today));
  app.use('/api/search', searchRoutes(pool));
  app.use('/api/weekly-review', weeklyReviewRoutes(pool, today));
  // #1327: per-user time zone, weight unit and currency; `saved: false` tells the first-run guide to show.
  const settings = settingsHandlers(pool);
  app.get('/api/settings', settings.get);
  app.put('/api/settings', settings.put);
  // #392: the Level menu (central module, project-standards#1268).
  registerLevelRoutes(app, pool);
  // #1600: what the account center shows for "my apps": counts and last activity of the user's records, no content.
  registerMeSummary(app, {
    app: 'plan-routine',
    pool,
    tables: [
      ['routines', 'updated_at'],
      ['diary_entries', 'updated_at'],
      ['project_links', 'created_at'],
      ['weekly_reviews', 'updated_at'],
      ['plans', 'updated_at'],
      ['mandalarts', 'updated_at'],
    ],
    serviceToken: options.meSummaryToken,
  });
  // #711: shared-ai calls the AI tools here with a signed token. Outside /api, so the proxy never reaches it.
  registerToolRoutes(app, {
    app: 'plan-routine',
    // With the sign-in on, a tool call runs as the user its signed token names (#399).
    tools: options.auth ? toolsAsCaller(tools, options.access) : tools,
    pool,
    publicKey: options.toolsPublicKey,
    requireBinding: true,
  });
  // Standard handlers (#145): the 404 and every error answer share one shape, and the error log carries the request ID.
  // A validation 400 also lists `fields: [{ path, message }]` so a form can show each message next to its field (#380).
  app.use('/api', notFound);
  app.use(createErrorHandler({ fields: true }));
  return app;
}
