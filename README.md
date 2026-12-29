# Plan · Practice · Routine · Feedback

A personal service for making plans, recording practice and routines, and improving them through feedback. There is one user (me); sign-in is the shared owner-only sign-in.

## What and why

Good intentions fade when the plan, the daily checklist and the look back live in different places. Plan Routine ties them together: long goals become 12-week and 4-week routines, today's checklist comes from them, a diary and a weekly review show what actually happened, and completion rates show where to adjust.

## Screenshots

Screenshots arrive with the screenshot work in [project-standards#1304](https://github.com/sirloinbh/project-standards/issues/1304).

## Demo

The app runs at `plan-routine.<root domain>` behind the shared owner-only sign-in, so there is no public demo. To try it, follow [Run](#run).

## Features

- **Today:** the daily checklist, the weekly routines still open this week, and the 4-week and 12-week routines still open in the last 7 days of their period, with amounts and skips.
- **Routines:** daily, weekly, 4-week and 12-week routines with schedules, linked to goals.
- **Plans and Mandalart:** plans with goals, and a Mandalart grid editor to break a goal into parts.
- **Diary and records:** a diary with mood and scores, and a history of past days.
- **Weekly review:** completion rates for the week and the routines missed most.
- **Completion rates:** trends per routine and per period, and mood statistics.
- **Evening reminder:** an optional Web Push message for routines that are still open.
- **Level and backup:** a goal level page with sub-goals, and a download of all data as JSON or CSV ([format](docs/data-export.md)).
- **Read tools for shared-ai:** the routines and today's summary can be asked about through the shared AI service.

## Architecture

```text
browser (React + Vite + TypeScript)
   |  /api (JSON)
Express + Zod  --  pg  -->  PostgreSQL 17
   |                         (migrations in database/migrations)
   +--> shared-auth (owner-only sign-in)
   +--> shared-ai (read tools)
   +--> Web Push (evening reminder)
```

- `frontend/`: React 19, Vite and Tailwind, with the shared design system.
- `backend/`: Express 5 with Zod validation and plain SQL through `pg`.
- `database/`: forward-only SQL migrations.
- `frontend`, `backend` and `database` live in this one repository as npm workspaces and folders.

## Technical highlights

- **One sign-in for every API path.** The API checks each `/api` session with the shared sign-in; it refuses to start without `AUTH_INTERNAL_URL` unless development mode or `AUTH_DISABLED=1` is set, and then it listens on 127.0.0.1 only.
- **One period calculation.** The weekly review and the statistics take week and period boundaries from the same module (`backend/src/periods.ts`), so a rate and a review agree on where a period starts and ends.
- **API contract.** `docs/openapi.json` is generated from the backend's operations, so the documented API follows the code.

## Run

```powershell
Copy-Item .env.example .env   # change the password and set OWNER_USER_ID (the comment there says where to find it)
docker network create shared-auth   # once; skip if shared-auth already created it
docker network create shared-ai     # once
$env:NODE_AUTH_TOKEN = "<a GitHub Packages read token>"   # read by the image build as a secret; never commit it
docker compose up --build -d
npm run db:migrate   # on a new volume the API starts, but every screen fails until this creates the tables
```

Open http://localhost:8107 . Data is stored in the `plan-routine-data` volume; `docker compose down -v` deletes it, so download a copy first ([data export](docs/data-export.md)). Without the shared-auth project running, `/api` calls are rejected (401); for a local look, use the development run in [CONTRIBUTING.md](CONTRIBUTING.md), which also has the Node versions, the command table, ports and the repo layout.
