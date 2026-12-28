---
title: "Tests and how to run them"
description: >-
  Types, lint, unit, component and end-to-end tests of Kontext: the commands, what each covers and how CI splits the
  end-to-end tests into lanes.
---
# Tests { #tests }

The commands, what they cover and how CI runs them. Before you write an end-to-end test, read [Robust E2E tests](development-e2e.md).

| | Command | What |
| --- | --- | --- |
| Types | `bun run typecheck` | TypeScript strict |
| Format and lint | `bun run lint` | Biome and `checks` |
| Unit | `bun run test` | Vitest: `src/lib/`, protocol helpers |
| Components | `bun run test` | Vitest with Testing Library |
| Deployment | `bun run test` | Vitest for `deploy/` |
| Integration | `bun run e2e` | JMAP, IMAP, CalDAV, CardDAV against Stalwart |
| End-to-end | `bun run e2e` | Playwright, desktop and phone |
| Documents | `bun run e2e` | documents against the stand-in |
| Places | `bun run e2e` | place suggestions against the stand-in |
| Accessibility | `bun run e2e` | axe-core and keyboard paths |
| App (PWA) | `bun run e2e` | the built app as installed |
| Dependencies | `bun audit` | known vulnerabilities; in CI on every push and nightly |
| Screenshots | `bun run screenshots` | images for docs and install dialog |

What they cover:

- **Format and lint:** `checks` ([firsttris/workflows](https://github.com/firsttris/workflows#checks)):
    - files up to 400 lines,
    - every page in `e2e/accessibility.spec.ts`,
    - texts in both languages, all used, none in the code,
    - no import cycles between modules,
    - no `let` outside tests.

    Existing deviations are recorded in `.checks/` (`checks <prüfung> --init`, `--clean`).

- **Components:** UI building blocks without a server (recipient field, keyboard shortcuts).
- **Deployment:** `compose.yaml` through `docker compose config` (needs the Docker CLI, no daemon),
  the Caddyfile with the real Caddy of `compose.yaml`, downloaded once from its GitHub releases into
  `.dev/bin/` and checked against the fixed SHA-512 in `deploy/caddy-binary.ts`.
- **Integration:** `e2e/integration.spec.ts` (IMAP: shared mailboxes).
- **End-to-end:** Pixel 7 as phone, a freshly created Stalwart on 28080, LiveKit on 27880 and Vite on
  5174; Chromium with fake camera and microphone.
- **Documents:** `e2e/documents.spec.ts` and `e2e/documents-links.spec.ts` against
  `dev/fake-schreibzeug.ts` (28097): sign-in through Kontext's provider, frame, saving and attaching
  attachments, sign-out, documents in chat, tasks, events and on contacts with their sharing, info@'s
  folder.
- **Places:** `e2e/places.spec.ts` against `dev/fake-places.ts` (28099, instead of Photon): choosing
  a suggestion, Escape, “Open in Maps”, on desktop and on phone.
- **Accessibility:** `e2e/accessibility.spec.ts` checks every page light and dark, on desktop and on
  phone, against WCAG 2.2 AA; `e2e/keyboard.spec.ts` the keyboard-only paths
  ([Accessibility](accessibility.md)).
- **App (PWA):** `e2e/pwa.spec.ts` against the built app as in production (server on 28090 serves
  `dist/`): updates, offline start, cache headers, Brotli, what is precached, sharing.
  `e2e/offline-pwa.spec.ts`: reading without a network in the installed app.
- **Screenshots:** the images in `docs/screenshots/` and for the install dialog in
  `public/screenshots/`.

**Windows:** run the tests in WSL, like everything else here; the suite is not tested natively on
Windows, where many tests in `deploy/`, `box/` and `server/` fail. Never run it natively in a
checkout that holds uncommitted or unpushed work: with Bun 1.4 on Windows, `rm("", { recursive:
true })` deletes the contents of the current directory
([oven-sh/bun#47420](https://github.com/oven-sh/bun/issues/47420)), and a test cleanup did exactly
that.

Tests therefore delete recursively only through `removeTempDir` (`dev/temp-dir.ts`), which
refuses everything that is not a full path inside the temp directory; `dev/cleanup-rule.test.ts`
fails on any other recursive removal in a test (the one exception: Playwright's
`e2e/backup.spec.ts` clears its server's directory under `.dev/`).

## Running the tests { #tests-ausfuehren }

Before the first `bun run e2e` (or `bun run screenshots`), download Playwright's Chromium once:
`bunx playwright install chromium`. If you already have a Chromium, point to it instead with
`PW_CHROMIUM_PATH=/pfad/zu/chromium` (`playwright.config.ts`); a full Chromium works too, started
without its print preview, which would otherwise hold the keyboard for a moment after printing. In
CI the tests run in the official Playwright image, which includes the browser.

`bun run check` does types, lint, unit and component tests and the build. `bun run e2e` builds the app first
(`bun run build`: `vite build`, then Brotli and gzip in advance, `dev/precompress.ts`), because the PWA tests
need the service worker, which only exists in the build; it is deliberately off in the dev server so that
reloading takes nothing from a cache.

The other tests then also run against the built app (`vite preview`,
`E2E_BUILT=1`), which loads immediately instead of compiling each module on first use; its service worker is
blocked there. If you start `playwright test` directly, you get the dev server.

Each person signs in once per test run through the form; after that their tests start with the cookies of that
session (`login` in `e2e/helpers.ts`), and after signing out, locking or a new password, with the form again.
Whether a kept session is still valid, `login` asks the server (`/jmap/session`) instead of waiting to see
where the app jumps – that raced with the app's own redirect.

## Parts and lanes { #e2e-teile }

The E2E tests take about an hour one after the other, so the CI runs them in twelve **lanes**. A lane
is a complete setup of its own (Stalwart, server, app, stand-ins) with its own ports and data
(`e2e/lane.ts`, `E2E_LANE`); a **part** is a CI job with two lanes next to each other.

- **Dealt out by duration:** `e2e/split.ts` gives each lane files that together take about as long
  as those of the others, by the numbers in `e2e/durations.json`. A new file needs no entry, it
  counts with an estimate. When the parts drift apart, `bun dev/e2e-durations.ts` reads new numbers
  from the logs of the last green runs on `main`.
- **A file stays in one lane,** so no lane is shorter than its longest file. Which files share a
  server changes with the numbers: a test must not count on another file having run before it, and
  leaves nothing behind that others trip over.
- **Ports and paths** come from `e2e/lane.ts`, never as a number in a test: it would reach into the
  other lane.
- **Locally:** `bun run e2e` runs everything in one lane on the ports named above,
  `bun run e2e:part --part 3/6` what the third job runs. The logs carry the lane at the start of
  each line; the reports are in `playwright-report/lane-0` and `lane-1`.
- **Traces** are recorded in the CI only for the second attempt, because recording slows down every
  test; locally and at night always.
