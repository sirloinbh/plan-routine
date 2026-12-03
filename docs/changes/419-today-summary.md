# Add the today_summary AI tool (#419)

Part of sirloinbh/project-standards#1312. The home screen reads one read-only tool from each app (`docs/ai-tools.md` in project-standards).

- `backend/src/today-summary.ts`: how many of today's daily routines are checked. Counts only; no names, titles or notes.
- `backend/src/ai-tools.ts`: the `today_summary` tool (read scope, optional `date`, default today in Asia/Seoul).
- Tests: `backend/test/today-summary.test.ts` (formatter); the integration test lists the tool.
