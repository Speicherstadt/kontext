---
title: "Sign-in, passkeys and company accounts"
description: >-
  How sign-in works in Kontext: OAuth with Stalwart, tokens, second step, passkeys and sign-in with a
  company account.
---

# Sign-in { #anmeldung }

Signing in: OAuth with Stalwart, the second step, passkeys and company accounts.

## Signing in with email and password { #anmeldung-ablauf }

Users and passwords stay in Stalwart.

1. The app sends email, password and – if set up – the authenticator app code (or the response of a
   [passkey](#passkeys)) to the server (`POST /api/auth/sign-in/stalwart`).
2. The server signs in via Stalwart's OAuth (authorization code with PKCE, without redirect): it sends the
   credentials together with the authorization request to Stalwart's `/api/auth` and reads the code from the
   redirect Stalwart returns (`server/stalwart.ts`).
3. It creates a Better Auth session and sets an httpOnly cookie.

### OAuth client and scopes

- Stalwart 1.0 only accepts clients it knows: Kontext is registered there as OAuth client `kontext`, with the
  scope `full` and the redirect URI `https://kontext.invalid/oauth`, which is never opened
  ([Installation](installation-stalwart.md#oauth), step 12).
- Kontext requests `urn:stalwart:oauth:scope:full` and so gets all permissions of the account (including for
  `x:AccountSettings`, `x:AccountPassword` and `x:OAuthGrant` in the settings), not just the scopes `mail`,
  `calendars` …
- Since Stalwart 1.0.3 there is no *first-party* for this anymore, a client only gets what it requests and is
  allowed (`crates/common/src/auth/oauth/scope.rs`).
- Kontext sends along the consent that Stalwart has every client obtain, because the sign-in happens in
  Kontext itself.

### Tokens

The Stalwart tokens are stored encrypted (AES-GCM) in SQLite, per session. The access token is renewed with
the refresh token when needed; Stalwart extends the latter as long as it is used. This way the app stays
signed in on the phone until you sign out (session 90 days, renewed on use).

### The second step of a session { #zweiter-schritt }

Which second step a session signed in with is noted next to its tokens (`stalwart_grant.second_step`,
`server/second-step.ts`): `code`, `passkey`, `sso` (company account) or empty when none is proven. The
[required second step](#zweite-stufe-pflicht) builds on it. The note survives renewing the token.

- **A code sent along proves nothing,** as Stalwart accepts any code for an account that has none. Only then
  does the server ask Stalwart, with the new token, whether the account has one (`x:AccountPassword/get`,
  `otpUrl`), and then has it check the same code once more, because the person may have set theirs up in
  between.
- **If that fails** or takes longer than five seconds in all, the sign-in succeeds and the note stays empty.
- **On behalf of another account** (`anna@…%admin`) it also stays empty, because Stalwart then checks the
  other person's code.
- **App passwords and agents** take the note of the session they are created in; if that is empty, they get
  `code` when the code asked for at that moment is proven in the same way.
- **Sessions from before the update** are `sso` if they have an issuer, otherwise empty.

## Required second step { #zweite-stufe-pflicht }

The requirement is one row in `company_setting` (`secondStepDuty`, the deadline; `server/second-step-duty/`;
the lock itself is in `server/second-step-gate/`). From the deadline, a session without a noted second step is
locked:

- **One place, closed by default.** `middleware.ts` runs before every route and lets a locked session through only to
  the routes in `OPEN_ROUTES`, by method and exact path (sign in and out, set up), and to the app's files. A test
  goes through all registered routes, so a new one is closed until someone adds it there. The answer is 403 with the code
  `second-step-required`, which takes the app to `/second-step`. Open event streams end within ten seconds.
- **Work without a cookie** asks the same `gate.ts` where it fetches the Stalwart token (`grants.accessToken`):
  agents, app passwords, push, snoozed mails. The main password is refused under `/dav`, as it proves no second step.
- **No extra request to Stalwart.** Each request reads the deadline and the note from SQLite. If the deadline cannot be read, everyone stays out (503).
- **Setting up** does not go through `/jmap`: `routes.ts` makes exactly the calls needed at Stalwart, with the
  person's password, and only while the account has no second step, so that a stolen password cannot add one next to it. It
  does not unlock the session; only signing in with the new code or passkey does. `notice.ts` writes the log entry and the mails.
- **Set up elsewhere** (settings, `/jmap`, directly at Stalwart): `setup-watch.ts` compares what each account has with
  the previous run of `recheck.ts` (`secondStepSeen` in `company_setting`) and reports what was added.
- **New app passwords and API keys at Stalwart** are compared the same way (`app-password-watch.ts`, `appPasswordsSeen`), by
  id and creation time, as Stalwart reuses ids. They outlast the deadline, and an expired password still allows changing the
  password, which lifts the expiry until the next run; one created in that gap also goes to Company admin.
- **Drafts:** from the deadline the server takes none, so an open app saves them twelve seconds before and goes to
  `/second-step` itself (`before-deadline.ts`).
- **The note says how someone signed in, not whether that still exists.** Every five minutes
  (`SECOND_STEP_TICK_MS`), `recheck.ts` therefore compares the notes with the accounts and clears those whose code or passkey is
  gone or whose passwords an external directory now checks. After the deadline it also signs people with
  unproven sessions out of Documents, once.
- **Programs that sign in directly at Stalwart** (IMAP, SMTP, POP3, ManageSieve, CalDAV, CardDAV, Exchange) never reach
  Kontext. So the same run lets the main password of everyone without a second step expire in Stalwart
  (`credentials/…/expiresAt`, `expiry.ts`). Stalwart then accepts it only to change the password and the code; app
  passwords, incoming mail, Sieve, out-of-office replies, shares and scheduled mails go on (checked with 1.3.2).
    - **The value is the mark:** always `2001-02-03T04:05:06Z`. Kontext takes back only that one and never touches another
      expiry, and needs no list of its own, so the way back works after a crash, with a new database and from the
      command line.
    - **Each run compares** what is with what should be and corrects the difference, 100 accounts per request, each read again just
      before. It runs every five minutes, after changes to employees, and when the requirement changes. A failure
      changes nothing for good; the next run makes up for it. Without the requirement it runs once after the start.
    - **Left alone:** groups, resources, accounts with other roles (Stalwart admins, Kontext's own), and domains whose
      passwords a directory checks. With an external directory for all, nothing expires.
    - **Setting up while expired:** Stalwart lets the person set up a code, but not a passkey. `expired-setup.ts` makes those
      calls with the server's key for the person's account; Stalwart still checks their password. The expiry is lifted only
      after the second step exists, so there is no gap, also if someone stops halfway.
    - **Limit:** an expired password also restricts sessions signed in with a passkey. So it cannot stay expired for
      people with only a passkey, and their password works in mail programs.

## Passkeys { #passkeys }

Stalwart stores passkeys (WebAuthn) since 1.1.0, alongside the password (`x:Passkey`,
`crates/jmap/src/registry/mapping/account/passkey.rs`); Better Auth still only holds the sessions. So there is no
second list next to Stalwart's accounts, and as soon as mail programs sign in to Stalwart via OAuth
([Roadmap](https://github.com/Speicherstadt/kontext/blob/main/ROADMAP.md)), the passkeys work there too.

### Signing in with a passkey

`signInWithPasskey` in `src/auth/auth.tsx`:

1. The app gets a challenge from Stalwart via the server (`POST /api/auth/sign-in/stalwart/passkey-options` →
   `/api/auth` with `type: "passkeyOptions"`).
2. The browser has the passkey sign it (`navigator.credentials.get`, without a list of keys: the browser
   offers what it has for the site).
3. The app sends the response to `POST /api/auth/sign-in/stalwart`.
4. The server passes it on to Stalwart as `authCodePasskey` with the same authorization request as for the password
   (`server/stalwart.ts`); from there it continues as [above](#anmeldung-ablauf).

- A passkey is a complete sign-in: Stalwart does not ask for a code afterwards.
- Stalwart checks the signature against its public address (`PasskeyRp::from_issuer`,
  `crates/common/src/auth/passkey/mod.rs`): origin and relying party must be the site on which the browser
  signs. That is why `STALWART_PUBLIC_URL` is Kontext's address (`deploy/compose.yaml`), and Kontext can make
  the request on its own sign-in page, without a redirect to Stalwart.
- A passkey that Stalwart does not know (anymore) is a failed sign-in; the page says what to do next.
- Failed attempts are counted per address (Better Auth) and in Stalwart's fail2ban; a passkey has no sign-in
  name they could count against.
- A passkey sign-in also asks for the passkey's PRF secret in the same request; it stays in the browser and
  unlocks one's own PGP key if a copy for that passkey exists
  ([Encryption](encryption-keys.md#mit-passkey-entsperren)).

### Creating, renaming and deleting

In *Settings → Password and security* (`src/features/settings/passkeys-card.tsx`, `src/jmap/passkeys.ts`):

- **Create:** `x:Passkey/registrationOptions` with the current password (and the code) returns the options,
  `navigator.credentials.create` makes the passkey, `x:Passkey/set` creates it with a name and the browser's
  response (`registration`); Stalwart checks challenge and origin. New passkeys are created with `prf: {}`,
  which Stalwart's check lets pass (extension data is skipped,
  `crates/common/src/auth/passkey/registration.rs`).
- **Rename and delete** go through `x:Passkey/set`. On deletion, Stalwart since 1.2.2 revokes all OAuth grants
  of the account (`crates/common/src/cache/invalidate.rs`, `is_passkey_removed`); Kontext then signs the
  session out right away.
- The conversion between Stalwart's base64url and the browser's buffers is in `src/lib/webauthn.ts`.
- The `sysPasskey*` permissions are held by the *User* role of a new Stalwart; an updated one lacks them
  ([Installation, Stalwart 1.1.0](installation-updates.md#stalwart-110)), and then the card is left out, as with a
  Stalwart before 1.1.0, which does not know `x:Passkey`.
- In development, Stalwart's public address is the app's (`--app` in `dev/stalwart.ts`), so passkeys work
  there too and in the e2e tests (`e2e/passkeys.spec.ts`, with Chrome's virtual authenticator).

## Kontext as identity provider { #identitaetsanbieter }

Kontext is also an identity provider: via OpenID Connect for Schreibzeug, see
[Documents](architecture-documents.md#dokumente), and via OAuth 2.1 for AI agents, see
[Agents (MCP)](architecture-agents.md#agenten-mcp). Both share one provider (Better Auth allows only one,
`server/oidc/provider.ts`). Kontext syncs the name Schreibzeug sees with the sender name in Stalwart on every
sign-in.

## Sign-in with a company account { #anmeldung-uber-firmenkonto }

With Stalwart Enterprise, the employees of a domain sign in with the company's provider (Entra ID, Google,
Keycloak; [Company admin](company-sign-in.md#sso), [Setup](installation-sso.md#sso-entra-id)).

### Why Kontext runs the flow itself

Stalwart's sources (v1.1.0) show how this fits together:

- Stalwart does **not** broker to the provider. An account in a domain whose `directoryId` points to an OIDC
  directory no longer has a password in Stalwart: `OpenIdDirectory::authenticate` rejects every sign-in with
  credentials (`crates/directory/src/backend/oidc/lookup.rs`), and Stalwart's sign-in (`/api/auth`) only knows
  password and passkey. So Kontext's route via `/api/auth/sign-in/stalwart` does not work for these accounts.
- Stalwart **accepts the provider's access token** as a bearer (`authenticate_bearer` →
  `authenticate_external_token` in `crates/common/src/auth/authentication.rs`): It finds the directory via the
  domain in the claim or the issuer, checks signature (JWKS), expiry, `aud` (`acceptedAudiences`) and scopes,
  and takes the address from `claimUsername`. Without an account it creates one, unless the domain has
  `allowScimProvisioning` (`crates/common/src/cache/directory.rs`).
- Which provider serves an address, Stalwart tells under `/api/discover/<Adresse>`: the provider's discovery
  document for a domain with an OIDC directory, otherwise Stalwart's own (`handle_discover_request` in
  `crates/http/src/auth/oauth/auth.rs`).

### The flow

So the Kontext server runs the authorization code flow with the provider itself (`server/sso/`):

1. The sign-in page asks `POST /api/auth/sign-in/sso/check` whether Stalwart sends the address to the
   configured issuer.
2. `GET /api/auth/sign-in/sso` takes the browser to the provider with PKCE, `state` and the address as
   `login_hint`. State and PKCE verifier are kept for ten minutes in a signed httpOnly cookie (path
   `/api/auth/sso`, SameSite Lax, so that the redirect back brings it along).
3. `GET /api/auth/sso/callback` exchanges the code with the client secret for the tokens and queries Stalwart's
   JMAP session with the access token – in doing so Stalwart checks the token and names the account.
4. It creates the session as with a sign-in with password (`server/open-session.ts`).

- The provider's tokens are stored encrypted in `stalwart_grant`, with the issuer in `issuer` and `sso` as the
  [second step](#zweiter-schritt); they are renewed and revoked at the provider (`server/sso/grants.ts`, RFC 7009
  only where it has a revocation endpoint; Entra ID has none).
- Without `offline_access` the provider gives no refresh token, and the session ends with the access token.
- Here too the browser only holds the session cookie; JMAP goes to Stalwart with the provider's token.

### Settings and SCIM

The settings live in two places:

- **Stalwart:** the OIDC directory (`x:Directory`, `@type: "Oidc"`, description “Firmenkonto (Kontext)”) and
  per domain `directoryId` and `allowScimProvisioning` (`server/company/sso.ts`, `ReloadSettings` after every
  change, because Stalwart builds its directories at startup and on reload).
- **Kontext's SQLite:** client ID, secret and scopes (`server/sso/store.ts`, the secret sealed), because
  Stalwart's directory only checks tokens and knows no client.

Kontext sets `unscopedTokens: "full"`: Entra ID cannot issue Stalwart's scope names, and Kontext needs all
permissions of the account as with the scope `full`; the boundary is the audience `aud`.

The **SCIM token** is an API key of the account `kontext-server@` (`x:ApiKey`, permissions `Replace`:
`authenticate`, `scimAccess`, `sysAccountGet`, `sysAccountCreate`, `sysAccountUpdate`, plus
`sysAccountDestroy` if the server has it), because Stalwart does not issue keys for other accounts; the IdP
reaches Stalwart's `/scim/v2` via Caddy.

Without a license Stalwart does not use per-domain directories and rejects SCIM; the routes under
`/api/company/sso` then change nothing (403), and the entry in the settings is missing.
