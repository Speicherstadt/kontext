---
title: "Writing robust E2E tests"
description: >-
  Rules for Playwright tests in Kontext: own test data, waiting for states instead of time, Berlin days and three runs at night.
---
# Robust E2E tests { #robuste-e2e-tests }

All tests in a CI [lane](development-tests.md#e2e-teile) share one Stalwart and one server database, and a
failed test runs once more in CI – in the state the first attempt left
behind. Therefore:

## Test data and time { #data }

- **The test data is read-only.** A test that creates or changes something brings it itself and
  names it uniquely (`unique()`, `addMail()` in `e2e/helpers.ts`) instead of replying to or
  moving seed mails – other tests count on them.
- **A test starts clean.** What an earlier attempt may have created (own key,
  certificate, folder in the “old provider”), it clears away at the start via the API.
- **The seed's day, not the clock's.** The seed places its events relative to the day it runs
  in Berlin; a test that runs after midnight is a day later. A test that looks for a seeded event
  takes the day from `seedDay()` (`e2e/seed-day.ts`), not from `new Date()`, and opens the view
  on it (`?date=`) or, where the view takes its day from the clock, sets the browser's clock to
  it with `atSeedDay(page)`.
- **Berlin days from one file.** In CI the runner runs in UTC (locally in the machine's time zone),
  the browser and the test data in Berlin.
  A test that needs a day or a time in Berlin takes it from `e2e/berlin.ts` (`berlinDay(1)` for
  tomorrow, `addDays()`, `inBerlin()`, `berlinClock()`) instead of formatting its own: days there
  are calendar days, right across midnight, the turn of the year and the changes of the clocks
  (`e2e/berlin.spec.ts`).

## Waiting and timing { #waiting }

- **Wait for states, not for time.** For background work (Autocrypt, sync,
  delivery) use `expect.poll` on the API instead of fixed pauses; `waitForTimeout` only to show
  that *nothing* happens within a time.
- **Wind the browser's clock forward instead of waiting.** A deadline that runs in the browser (a
  notice with “Undo”, saving a draft) is skipped with `page.clock`; deadlines of the server or of
  Stalwart are not affected by it, there the test makes them short.

  `deletionSent()` in
  `e2e/helpers.ts` and `stopwatch()` / `autosaveDue()` in `e2e/autosave.ts` do it for the two common
  cases. Call `page.clock.install()` after signing in and before the deadline starts (one already
  running stays real), and not while the frame of a mail loads. From then on the page is ahead of
  the real time.
- **Account for the immediate display.** Your own chat message appears immediately
  (`data-message="pending-…"`) and briefly next to the server's; look for the server's
  (`:not([data-message^="pending-"])`) or deliberately `.last()`.
- **Find mails without text filters.** Stalwart answers the text filters of `Email/query` (`text`, `from`, `to`,
  `subject`, `body`) from its full-text index, which it fills in the background;
  a mail that just arrived is missing there for a while, and the check “the word is in no
  mail” would be green for the wrong reason. Tests fetch the newest mails (`recentMails()`,
  by subject `mailsWithSubject()`, folders via `mailboxWithRole()` in `e2e/helpers.ts`) and
  search themselves; `rawInboxMail()` reads what is on the server.
- **Only type once the focus is there.** After a menu, the focus returns to the text a moment later;
  keys typed before that go nowhere (`await expect(feld).toBeFocused()`).
- **Only measure sizes once they are settled.** What appears or grows only after loading
  (tiles of a call, a message just sent) is measured with `expect.poll`,
  not with a single `boundingBox()`.

- **The phone box stand-in only uploads once Kontext knows the call.** It reports a call
  and uploads a fax or voicemail in the same breath; if the upload came first, there would be an “Unknown
  call” (`dev/fake-box.ts`, `uploadOnceKnown`).

## CI runs { #night }

- **Three times at night.** The nightly CI run executes every E2E test three times and without retries
  (`--retries=0`): three passes in a row, each with a fresh Stalwart and the same
  files per lane as for a pull request. Whatever fails there is flaky and gets
  fixed, not skipped. Not `--repeat-each=3`: with all copies on one server
  the tests collide in a way they never do for a pull request. Locally that works with
  `bun run e2e --repeat-each=3`, on a branch with **Actions → CI → Run workflow** and “repeat”.

## Finding elements { #elements }

- **Do not look for hints via `title`.** Buttons show their name as a tooltip
  (`src/components/ui/tooltip.tsx`), not as `title`; tests find them by role and name
  (`getByRole("button", { name })`), the hint itself after a `hover()` via
  `getByRole("tooltip")`.
- **Answer questions in the app's dialog.** Kontext asks before deleting in a dialog of its own
  (`src/components/ui/confirm.tsx`), never with `window.confirm`. A test clicks the action in it,
  for example `page.getByRole("alertdialog").getByRole("button", { name: "Löschen", exact: true })`
  (the tests run in German), instead of `page.on("dialog", …)`; a Vitest test renders the
  component inside `ConfirmProvider`.
- **Lists only show what fits on the screen.** The mail list only renders the visible
  rows. An old mail from the test data sits below everything other tests wrote before;
  a test that looks for it among many results sorts by “Oldest first”.
