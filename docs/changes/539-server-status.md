# #539 The server status recovers

- Issue: [#539](https://github.com/sirloinbh/plan-routine/issues/539)
- Branch: `feat/545-diary-date-and-form-labels`
- Date: 2026-12-30 (Asia/Seoul)

## Purpose

`app.tsx` had its own `useHealth` that asked once. A page opened during a deploy showed an error until a reload.

## Changes

- `frontend/src/app.tsx` uses the shared `useHealth` of `frontend/src/health.ts`, which tries again every 10 seconds and when the browser is back online.

## Verification

- `app.test.tsx`: after a failed first check the status turns to "Server connected" without a reload. The retry every 10 seconds is covered by `health.test.ts`.
- Chrome: the same at 390x844 and 1440x900.
