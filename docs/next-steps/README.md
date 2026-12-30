# Next steps

Last updated: **2026-12-30 (Asia/Seoul)**.

What the app does today and what an agent has to know before changing it. The open work is the [issue list](https://github.com/sirloinbh/plan-routine/issues); what each change did is in [docs/changes](../changes/), and the history by date is in [docs/daily](../daily/README.md). Feature detail belongs there, not here.

## What to do next

Take the open cards by priority. The parent issues are [#519](https://github.com/sirloinbh/plan-routine/issues/519) (access control, restore and recovery), [#520](https://github.com/sirloinbh/plan-routine/issues/520) (routine, plan and review logic), [#521](https://github.com/sirloinbh/plan-routine/issues/521) (screen state, navigation and accessibility), [#400](https://github.com/sirloinbh/plan-routine/issues/400) (engineering level) and [#557](https://github.com/sirloinbh/plan-routine/issues/557) (agent audit).

Waiting on someone:

- [#558](https://github.com/sirloinbh/plan-routine/issues/558), restore of files over 1 MB: only the proxy change in [project-standards#1821](https://github.com/sirloinbh/project-standards/issues/1821) is left, and it needs the owner's approval.
- The `minimatch` override pins 11.0.13. The ESLint packages in the lockfile now ask for version 11 themselves, so [#612](https://github.com/sirloinbh/plan-routine/issues/612) (from 2027-01-08) updates or removes it. It is a development-only dependency.

Never checked: the screens with a real screen reader.

## The app today

- **Sign-in and users** ([#399](../changes/399-user-scope-tables.md)): every `/api` path except the health check is behind the shared owner-only sign-in. Each row of user data has a `user_id`, and row-level security is forced on those tables. The production database role skips row-level security, so only the user in `OWNER_USER_ID` is let in; without that value the API does not start.
- **Menu** ([#409](../changes/409-menu-groups.md), `frontend/src/app.tsx`): Do (Today, Diary, Daily, Weekly and 4-week routines), Plan (Plans, 12-week routines, Mandalart), Review (Records, Weekly review, Completion rates, Level), then Settings. A phone has four tabs and a More sheet. `/` goes to `/today`. Search is in the top bar.
- **Level** ([#392](../changes/392-level-menu.md)): the central module, with its own tables (migration 017). They have no `user_id`; only the owner may open the page.
- **Plans** ([#341](https://github.com/sirloinbh/plan-routine/issues/341)): `week`, `twelve_week`, `year` and `decade`. The server moves `periodStart` to the start of its period. A decade plan is listed in each of its ten years ([#528](https://github.com/sirloinbh/plan-routine/issues/528)). The 12-week goals are `twelve_week` plans ([#344](../changes/344-goals-on-plans.md)).
- **Mandalart** ([#345](../changes/345-mandalart-data-model-api.md)): all 81 cells are stored. The server copies each sub-goal into the centre of its block and ignores a centre the client sends.
- **Export and restore** ([data export](../data-export.md)): the JSON export finds the tables at request time, so a new table is included without a code change. `POST /api/export/import` restores it in one transaction ([#406](../changes/406-json-import.md)), for the signed-in user ([#525](../changes/525-per-user-restore.md)), and can keep the tables an older file lacks ([#577](../changes/577-restore-older-export.md)).
- **Create requests** take an `Idempotency-Key` ([#405](../changes/405-idempotent-creates.md), migration 018).
- **AI tools for shared-ai**: read-only tools in `backend/src/ai-tools.ts`, among them `schedule_items` for the personal assistant ([#508](../changes/508-schedule-items.md)). They run as the user their signed token names.
- **Evening reminder** ([#249](https://github.com/sirloinbh/plan-routine/issues/249)): Web Push, sent by the API process as the owner.
- **Migrations** go up to `020_user_settings`. Take the next free number at merge time and never edit an applied file.

## Rules that are easy to break

- **Skipped is not missed** ([#243](../changes/243-skip-check.md)): a skipped period is left out of both counts everywhere and neither breaks nor extends a streak.
- **A schedule change applies to the whole history** ([#276](../changes/276-edit-routine-schedule.md)). Changing once a week to N times, or back, rewrites the checks and cannot be undone.
- **Today and Records can differ for a past date**: Today shows every routine that exists now, Records the ones that existed on that day (#10).
- **Screens carry no explanatory, example or motivational text** (#373): no page descriptions and no input placeholders. Labels, errors, empty-state hints that name the next step, status text and dialog consequence text stay.
- **The diary does not reload in the background**: its form is a working copy, and a refresh must not replace what the user typed.

## Working in this repo

- **DB integration tests** (`backend/test/*.integration.test.ts`) are skipped without `TEST_DATABASE_URL`, so a local run without it does not verify the database. The shell value of this variable may point to another project's database: set it for each command ([DB document](../../database/README.md)) and run one test process at a time.
- **Browser tests** (`npm run test:e2e`, Playwright with axe) need a test database too. CI runs them.
- **Never run `npm ci` or `npm install` in a worktree whose `node_modules` is a link** to another checkout.
- **A frontend test that times out on a busy PC**: add `--testTimeout=60000`.
- **CodeQL `js/missing-rate-limiting` alerts** are closed by the agent as false positives (user decision, 2026-10-31): `frontend/nginx.conf` and the API limit the requests. Ask the user about any other rule.
- **`scripts/gh-project.ps1` on macOS**: `USERPROFILE="$HOME" pwsh -NoProfile -File scripts/gh-project.ps1 <gh args> --repo sirloinbh/plan-routine`. Do not switch gh accounts.
- **Run the merge command alone**, after reading the result of the step before it (#85).
- **Exported files are real data.** Never commit them or attach them to an issue or a PR. `docker compose down -v` deletes all data, so download a copy first.

## Deployment

A merge to `main` deploys through the server's autodeploy once every CI run of the commit has passed. Never deploy by hand. The GitHub deployment records (environment `production`) show which commit the server runs. Creating AWS resources needs a separate request.
