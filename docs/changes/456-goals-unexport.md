# Un-export two goal constants (#456)

`goalColumns` and `pastGoal` in `backend/src/data/goals.ts` (added in #453) are used only inside that file, so knip flagged them as unused exports. They are now module-private. No behavior change; nothing else imported them.
