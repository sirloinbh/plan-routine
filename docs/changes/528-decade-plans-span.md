# A 10-year plan is listed for all ten years (#528)

Issue: https://github.com/sirloinbh/plan-routine/issues/528

`GET /api/plans?horizon=decade` returned only the plans that start on January 1 of the current year. A plan for 2026 to 2035 would have left the Plans page on 2027-01-01, with no other screen to show, edit or finish it.

- `backend/src/data/plans.ts` (`listPlans`): for the decade horizon it returns every plan whose ten years contain the date, earliest start first. The other horizons are unchanged.
- **A plan whose first year is still ahead is shown once that year starts.** The page asks for the plans of today. Reaching other periods is the period navigation of #540.
- The `period` in the answer is still the ten years from January 1 of the year asked for; each plan carries its own start and end, which the page shows on its row.

## Verification

- `backend/test/db-plans.integration.test.ts`: a decade plan is listed in its first and tenth year and in between, not the year before or after; a 2026 plan is marked done and still listed in 2027, and is gone in 2036. It needs `TEST_DATABASE_URL`, so it was skipped locally and runs in CI.
