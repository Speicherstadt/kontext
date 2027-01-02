# Installation: implementation details

For developers. This file is read here in the repository; it is not part of the website. It keeps the sentences
with code paths that the pages on [Installation](https://kontext.email/installation.html) leave out.

- **installation.md:** Stalwart answers the HTTP-01 challenge on port 8080 (`crates/http/src/request.rs`).
- **installation-stalwart.md:** Kontext retries a request rejected this way a few more times after a short pause (`src/jmap/client.ts`)
- **installation-setup-command.md:** What exactly it does is in `server/stalwart-setup.ts`.
- **installation-setup-command.md:** What exactly the command does is in `server/stalwart-storage.ts`.
- **installation-stalwart-versions.md:** **Everyone signs in once again:** Stalwart discards grants from the time as a *First-party* client as soon as Kontext renews the token (`invalid_grant`, `crates/http/src/auth/oauth/token.rs`)
- **installation-reference.md:** What the server itself reads (`server/env.ts`). `compose.yaml` sets only the lines under `kontext: environment:`
- **installation-reference.md:** otherwise the server uses development values (a fixed secret, admin and LiveKit from `dev/config.ts`)
- **installation-hardening.md:** CI starts Stalwart's image hardened like this and checks that the mail ports are open and SMTP answers (`docker/check-stalwart.sh`).
- **vps.md:** Kontext needs all three: Stalwart delivers to other mail servers over 25, and connected external mailboxes (Gmail, GMX …) send over 465 or 587 (`server/external/smtp.ts`).
- **vps-kontext.md:** If Schreibzeug doesn't find Kontext at startup (DNS not there yet, Kontext still starting), its log shows `Discovery fetch failed … Provider skipped` and Kontext's shows `Schreibzeug antwortet nicht`: harmless, Better Auth asks again on the first “Anmelden mit Kontext” (“Sign in with Kontext”) (`retryDiscovery` in `better-auth/plugins/generic-oauth`), no restart needed.
- **vps-stalwart.md:** Everything from Setting up Stalwart also works through Stalwart's management API (JMAP, `x:<Objekt>/get|set`, the objects in Stalwart's `crates/registry/src/schema/structs.rs`), on the server against `127.0.0.1:8080`.
- **vps-stalwart.md:** Kontext talks to it directly, without the header, and every request writes `X-Forwarded-For header is missing` to the log (Stalwart then uses the connection's address, `crates/http/src/request.rs`).
- **vps-stalwart.md:** If the key is ever deleted and the setup command makes a new one, it sets a new password for this account (`server/stalwart-setup.ts`): repeat this step for the new key.
- **vps-stalwart.md:** Kontext creates the role `Firmenverwaltung (Kontext)` the first time someone signs in to Kontext, only with this name (`server/company/management.ts`)
- **vps-stalwart.md:** After that, the boss creates all other employees and shared mailboxes **in Kontext**: Kontext also shares the calendars as “Availability only” with the colleagues (`newcomerPatches` in `server/company/availability.ts`).
- **vps-go-live.md:** A test mail injected on the server itself into port 25 is no good for checking: without DKIM, Stalwart's spam filter rates it as spam, and spam goes into the spam folder before the rules (`server/rules/script.ts`).
