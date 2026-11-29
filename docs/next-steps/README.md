# Next steps

Last updated: **2026-11-29 (Asia/Seoul)**.

The first list of cards for the basic features is in roadmap [#14](https://github.com/sirloinbh/plan-routine/issues/14). Read the current state from this document and the issue list. Finished feature cards: #3, #4, #5, #6, #7, #8, #9, #10, #11, #12, #19, #34, #41, #42, #44, #45, #47, #52, #60, #64, #66, #70, #73, #75, #76, #79, #87, #126, #145, #151 to #159, #162 to #174, #178, #222, #233, and from the 2026-11-23/24 run #242 to #248, #250, #257, #258, #262 to #265, #270, #276, #277, #280, #281, from the review round #288 to #295 and #304, from phase 2 #308 to #312 and #317, and from 2026-11-26 to 2026-11-29 #249, #320, #322, #323, #328 to #330, #333, #341 to #348, #352, #353, #364, #366, #369, #371, #373, #375, #377 and #380 (see the [2026-11-24 summary](../daily/2026-11-24.md), the [2026-11-26 summary](../daily/2026-11-26.md) and the [2026-11-29 summary](../daily/2026-11-29.md)). #101 was closed as not planned on 2026-11-29 (blocked upstream; the `minimatch` override stays). #160 and #161 were closed as not planned: #178 moved the screens onto the shared query layer instead (see the [2026-11-23 summary](../daily/2026-11-23.md)). The epics #103, #147 to #150, #179, #239 to #241, #327, #338 to #340, #351 and #365 are closed. There are no open issues.

## What to do next

Everything left needs the user. There are no open issues and no open PRs.

1. **Confirm the production backup from before migration 016.** Migration 016 (#344) copied the 12-week goals into `plans`, then dropped `twelve_week_goals` and `twelve_week_goal_routines`; the drop cannot be undone. It ran on the server DB with the deploy of `3d075d1` (2026-11-28 22:26 UTC, 07:26 KST on 2026-11-29). PR #361 asked for a production backup before the merge, and the coordinator sent the merge, but the repo does not record the backup. If you have no backup from before that time, the copy in `plans` (with `legacy_goal_id`) is now the only copy of the goals: check the 12-week page.
2. **Check the screens against the real server data.** New since 2026-11-26 and not yet seen with real data: the Plans page (four horizons), Mandalart (list, 9x9 grid, editor), the top-bar search, and the 12-week page after migration 016. From the earlier list, still unseen with real data: the weekly review, the "Download your data" files (open the CSVs in a spreadsheet), skipping a check, streaks and trends, schedules and amounts, editing a routine, and the mood table. Also still unseen: a real screen reader, dark mode of the link select box, the tab-close warning dialog, and the Spinner on the goal, retrospective, link and name save buttons.
3. **If the ESLint plugin ever accepts `minimatch` 11.** #101 is closed as not planned: `eslint-plugin-jsx-a11y-x` 0.2.0 (latest, 2026-05-10) still needs `^10.2.5`, and `glob@7.2.3` via `@lhci/cli` also relies on the override. The versions are pinned through the central standards, so the removal goes through [project-standards#392](https://github.com/sirloinbh/project-standards/issues/392). Recheck with `npm view eslint-plugin-jsx-a11y-x dependencies.minimatch`.

Back up before you remove a volume: `docker compose down -v` deletes all data. Download a copy first ([docs/data-export.md](../data-export.md)).

## Open PRs

None.

## Things to know

- **`/` redirects to `/today`** (#167); there is no dashboard page.
- **The menu order** is Today, Weekly routines, 12-week routines, Plans, Mandalart, Diary, Daily routines, 4-week routines, Records, Weekly review, Completion rates, Settings (`frontend/src/app.tsx`, shared order from #328). There is no Search page; search is in the top bar.
- **Migrations 008 to 016** came from the runs since 2026-11-23: `008_weekly_reviews` (#242), `009_diary_scores` (#247), `010_routine_skips` (#243), `011_routine_schedules` (#245), `012_check_amounts` (#246), `013_push_subscriptions` (#308), `014_plans` (#341), `015_mandalarts` (#345), `016_goals_on_plans` (#344). Each lane took the next free number at merge time. Never edit an existing migration. The deploys apply them on the server (016 ran on 2026-11-28 UTC).
- **Plans** (#341 to #344): four horizons, `week`, `twelve_week`, `year` and `decade`. `POST` and `PATCH` snap `periodStart` to the start of its period; a decade starts on Jan 1 of the chosen year. The horizon of a plan cannot change. **The 12-week goals are `twelve_week` plans** since migration 016: `/api/goals` and the 12-week page read and write `plans` and `plan_routines`, and `legacy_goal_id` keeps a copied goal's old id ([record](../changes/344-goals-on-plans.md)).
- **Mandalart** (#345 to #347): every Mandalart stores all 81 cells (user decision). The grid is `cells[block][position]`; block 4 holds the main goal and the 8 sub-goals, and the server copies each sub-goal into the centre of its block on every save and read, so a client-sent centre is ignored.
- **The export finds tables at request time** (`GET /api/export`, #248): it lists the public tables from `information_schema`, so a table added by a later migration is exported without a code change. Only `schema_migrations` is left out. Import (restore from JSON) is not built.
- **Search is the shared top-bar search** (#375). The old Search page with its routine and missed-day filters was removed in #348. `GET /api/search?q=` (1 to 100 characters) returns at most 20 records, newest first, from diary entries (body and notes), plans (title, description, review note), Mandalarts (title and cell text) and active routines (name). Every word must appear, ignoring case; `\`, `%` and `_` match literally. A diary result opens `/diary` on today, because the diary keeps the chosen day in its own state, not in the address ([record](../changes/375-search-content.md)). `pg_trgm` is only to be added if it gets slow, and that is a DB extension, so ask first.
- **Screens carry no explanatory, example or motivational text** (#373): no page descriptions and no input placeholders. Labels, errors, empty-state hints that name the next step, status text and dialog consequence text stay. The screens use the shared design-system components (#371).
- **`npm run check` includes `standards:check`** (#364), and **the frontend tests load the managed `standard-setup.ts`** (#377), so `findBy*` and `waitFor` wait up to 8 seconds.
- **Deployment records**: autodeploy writes a GitHub deployment record after each deploy (environment `production`); the records exist for the merges since 2026-11-28, so the server has the SSM token `/sirloinbh/shared/github-ops-token`. Use them to see which commit the server runs.
- **Skipped is not missed** (#243, #244, #262, #263): a skipped period is left out of both counts on Records, Stats, the diary progress and the mood table, neither breaks nor extends a streak, and shows as "Skipped" everywhere.
- **Editing a routine's schedule applies to the whole history** (#276, Q1 A): past periods are re-evaluated. A unit change or removal keeps the amounts, which are hidden while the routine has no unit (Q2 B). **Once-a-week to N-times and back is not reversible** (Q3 B): once to N keeps the check on the week's Sunday and loses which day; N to once merges a week's checks into one on the Sunday with the earliest check time and the summed amounts. It runs in one transaction and writes an `audit_log` entry ([record](../changes/276-edit-routine-schedule.md)).
- **Backend integration tests are per-feature files** (`backend/test/db-*.integration.test.ts`) and `npm test -w backend` runs with `--test-concurrency=1` because they share one test database (#158). They are skipped without `TEST_DATABASE_URL`, so do not report the DB as verified from a local run.
- **`scripts/gh-project.ps1` works on macOS** when `USERPROFILE` is set: run it as `USERPROFILE="$HOME" pwsh -NoProfile -File scripts/gh-project.ps1 <gh args> --repo sirloinbh/plan-routine`. Do not switch gh accounts.
- **The screens load data through the shared query layer** (`@tanstack/react-query`, #178). The diary has no background reload on purpose: its form is a working copy of the load, and a refresh must not replace what the user typed.
- **Never run `npm ci` or `npm install` in a worktree whose `node_modules` is a symlink** to another checkout; every lane shares it.
- **Clear `TEST_DATABASE_URL` before local tests.** This variable in the shell points to another project's DB (`study_test`). On 2026-10-31 a test created 2 empty tables in that DB, and they were deleted with the user's approval. This project's test DB is `plan_test`: set `TEST_DATABASE_URL` per command to the local one ([DB document](../../database/README.md)) and hold the check lock, one test process at a time.
- **If a local frontend test fails with a timeout, add `--testTimeout=60000`.** The default limit can be too short when the PC is busy.
- **The progress for past dates can differ between "Today's check" and "Records".** Today's check shows every routine that exists now, so a routine created later can still be checked on a past date, while Records counts the routines that existed on that day (#10).
- **The cause of the earlier intermittent failure was found.** The `fetch failed: bad port` error in backend tests happened when a random port was a port that `fetch` blocks. It was fixed in #47.
- **The agent closes CodeQL `js/missing-rate-limiting` alerts.** The user approved this on 2026-10-31. The reason is the `/api/` request limit in `frontend/nginx.conf`. For alerts of other rules, ask the user.
- **Run the merge command alone, after looking at the result of the earlier work.** Running them in parallel once merged a commit from before the fix (#85).
- **Exported files are real data.** Never commit them or attach them to issues or PRs.

## Labels

- Priority: `priority/P0` to `priority/P4`. The criteria are in chapter 2 of `std-backlog`.
- Type: `type/feature`, `type/docs`, `type/security`, `type/chore`, `type/research`
- Feature: `기능: 루틴` (feature: routine), `기능: 체크리스트` (feature: checklist), `기능: 일기` (feature: diary), `기능: 기록·열람` (feature: records and viewing), `기능: 프로젝트 연계` (feature: project link)
- Kind of work: `작업: DB` (work: DB), `작업: API` (work: API), `작업: UI` (work: UI), `작업: 설계` (work: design)
- Other: `추적` (tracking; an issue that groups several cards), `accessibility`

## Execution boundary

Never deploy by hand: a merge to main deploys through the server's autodeploy (live; see the deployment records). Creating AWS resources is done only on separate request. The ECR repository for the shared infrastructure is added to the list in `shared-aws-infrastructure` at the first deployment.
