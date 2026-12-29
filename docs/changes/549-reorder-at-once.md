# #549 A new routine order shows at once

- Issue: [#549](https://github.com/sirloinbh/plan-routine/issues/549)
- Branch: `feat/544-routine-periods-order`
- Date: 2026-12-30 (Asia/Seoul)

## Purpose

Every key press sent a request, and presses during a request were ignored although the list announced them as moves. Escape right after a move announced a cancel that the server never got.

## Changes

- `frontend/src/use-routine-list.ts`: a move changes the order on screen at once. It is sent when the order has stayed still for 0.4 seconds, as one request with the last place. Moving back to where the routine was sends nothing.
- Requests go one after another, because each one is a place in the order that the one before it left. Moving a second routine sends the first one's move right away.
- A failed move puts the order back, drops the moves made after it and says so.
- A waiting move is sent before any other change to the list and when the page is left. Closing the browser within 0.4 seconds of a move can still lose it.
- The message after a save is "Saved the new order". A swap of two neighbours reads the same from either side, so the old message could name the other routine.
- `frontend/src/routine-order.ts`: `sameOrder` and `withGroupOrder`.

The Up and Down buttons work as before.

## Verification

- `routines.test.tsx`: two quick presses, Escape before and after the save, two routines in a row, a refused move, leaving the page, and a button pressed while a move waits.
- Chrome at 390x844 (keyboard) and 1440x900 (keyboard and mouse drag): the order on screen, the requests and the order after the save agree.
