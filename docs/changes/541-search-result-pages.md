# #541 Search results open the page that shows the record

- Issue: [#541](https://github.com/sirloinbh/plan-routine/issues/541)
- Branch: `fix/541-search-result-pages`
- Date: 2026-12-30 (Asia/Seoul)

## Purpose

Every routine result opened Daily routines, every diary result opened today's diary, and every plan result opened the This week tab, so the record was often not on the page.

## Changes

- `backend/src/data/search.ts`: a routine opens the page of its cadence, a diary entry opens `/records?date=<entry date>`, and a plan opens `/plans?horizon=<horizon>`. A 12-week plan still opens `/twelve-week`, which lists goals of past periods too. The answer keeps its shape.
- `frontend/src/records.tsx`: reads `?date=` at every visit, so a search on the Records page moves to the day, also when the same day is chosen again. On a phone the named day opens in its sheet; before, only its month showed.
- `frontend/src/plans.tsx`: `?horizon=` opens that tab. A tab chosen on the page is not written to the address, because saving a plan changes the tab while the form's leave guard still owns the history entry.

## Tests

- `backend/test/search.integration.test.ts`: the path of each cadence, horizon and a diary entry (real tables).
- `frontend/src/records.test.tsx`, `frontend/src/plans.test.tsx`: the address opens the day or the tab, on arrival and while the page is open; the phone sheet.

## Limits

- The Plans tabs list the current period only, so a plan of an earlier week or year opens the right tab but is not listed there.
