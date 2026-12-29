# A note-only review keeps the plan status (#531)

Issue: https://github.com/sirloinbh/plan-routine/issues/531

The 12-week review sends every goal with its current Achieved answer, which is empty until it is answered. Saving only a note set the status of a plan marked Done or Dropped on the Plans page back to Planned.

- `backend/src/data/goals.ts` (`saveGoalReviews`): the status follows the Achieved answer only when that answer changes. A changed note alone keeps the status, whether or not there is an answer.
- Clearing an earlier answer still returns a done or dropped goal to Planned.
- **`updatePlan` does not set `achieved`.** The answer belongs to the review, which opens only after the period ends. Setting it from the Plans page would mark a goal of a running period as reviewed.

## Verification

- `backend/test/db-goals.integration.test.ts`: Done and Dropped survive a note-only review, an answer still sets the status, clearing it returns to Planned, and a new note beside the same answer keeps a later status. It needs `TEST_DATABASE_URL`, so it was skipped locally and runs in CI.
