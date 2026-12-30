# 610. Match the page title and the keyboard move of the shared kit

- Why: With the shared kit 1.12.0 the tab title is `<page> · <app name>`, and a routine moved with the keyboard is saved once, when it is put down. Seven tests expect the old behavior.
- The tab title uses the app name of the top bar and of `index.html`: `Today · Plan · Practice · Routine · Feedback`.
- The keyboard tests put the routine down with Space. This also works with the kit in use today.
- The test for Escape after a save is removed: with the new kit nothing is saved before the routine is put down.
