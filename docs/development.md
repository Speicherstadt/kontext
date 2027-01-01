---
title: "Developing Kontext locally"
description: >-
  Run Kontext on your machine: one command starts a local Stalwart, test data, the Kontext server, the app and LiveKit for calls.
---
# Development

Requires [Bun](https://bun.sh) 1.4 on Linux or macOS (Windows via WSL). Docker is not needed: the
development script downloads Stalwart as a single file from GitHub.

```bash
bun install
bun run dev   # Stalwart, test data, Kontext server and app: http://localhost:5173
```

`bun run dev` uses `bun run --parallel` to start everything side by side in one terminal, each line
prefixed with the name of its script:

| Script              | What it does                                                         |
| ------------------- | -------------------------------------------------------------------- |
| `dev:stalwart:seed` | Stalwart on 18080 (with download the first time), then the test data |
| `dev:livekit`       | [LiveKit](#livekit) for calls                                        |
| `dev:server`        | the Kontext server on 18090 (login, JMAP; restarts on changes)       |
| `dev:app`           | Vite on 5173                                                         |
| `dev:demo`          | creates tasks and chat once the test data and server are there, exits |

Loading the test data is idempotent; a second start creates nothing twice.

## Stopping and restarting { #starten-und-beenden }

- **Stop:** Ctrl+C stops everything, Ctrl+Z pauses everything (resume with `fg`): the terminal sends
  both to all processes in the foreground.
- **A script fails:** `bun run --parallel` stops the rest. A script that exits with 0 (`dev:demo`, a
  shared Stalwart, a shared or missing LiveKit) leaves the others running.
- **Stalwart already on 18080:** `bun run dev` uses it and only loads the test data. If a different
  service answers there, it aborts with the port and the reason.
- **Stalwart in its own terminal:** `bun run dev:stalwart` (log in the console), so it keeps running
  while you restart the rest.
- **Single scripts:** `bun run dev:server` and `bun run dev:app` also work on their own. Vite's
  keyboard shortcuts (`h`, `r`, `o`, `q`) only exist with `bun run dev:app` alone: under
  `bun run --parallel` no script gets the keyboard.
- **Stalwart's log** is in `.dev/stalwart.log`.

## LiveKit (calls) { #livekit }

- `dev/livekit.ts` listens on 17880, media over TCP 17881 and UDP 17882, only on 127.0.0.1.
- On Linux the script downloads the release file from GitHub, on macOS it takes `livekit-server` from
  the PATH (`brew install livekit`).
- If it cannot be downloaded, does not start or exits, `dev:livekit` reports that and exits with 0;
  everything except calls keeps working.
- Vite passes `/rtc` on to LiveKit, LiveKit's webhooks go to the server.
- You try a call with two browser windows (one private), say Jonas and Anna.

## More for developers { #mehr }

- [Stand-ins for other services](development-stand-ins.md): IMAP, PST, Microsoft 365, places, Documents, phone box
- [Local Stalwart and test data](development-data.md): options, database, seed and logins
- [Tests](development-tests.md): commands, what they cover, lanes
- [Robust E2E tests](development-e2e.md): rules before you write one
- [CI and documentation](development-ci.md): workflows, website, dependency updates
- [Screenshots, releases and demo](development-release.md)
