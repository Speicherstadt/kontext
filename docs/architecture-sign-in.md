---
description: >-
  How sign-in, sessions, access for devices, passkeys and sign-in with a company account work.
---

# Sign-in { #anmeldung }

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
  ([Installation](installation.md#3-stalwart-einrichten), step 12).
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

### The second step of a session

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

## End of a session { #sitzungsende }

### The page loads again

The end of a sign-in loads the page again (`leaveApp` in `src/main.tsx`), so that the next one starts with
nothing of the account in memory; this holds for every store, also new ones.

- It applies to “Sign out” in the menu, signing out after inactivity, a session that ended elsewhere, and
  Kontext's other open tabs, also when one of them only finds that the session is gone (`BroadcastChannel`,
  `src/auth/signed-out.ts`; public pages stay and load again once they lead into the app).
- A page the browser kept for its back button (back/forward cache) loads again as well, as no tab's message
  reaches it there.
- Both go blank at once and finish saving an open draft before they load again.
- The demo keeps its page: its data lives there, and whoever switches the person should find it again.

### A sign-out the server has not confirmed

Signing out waits at most five seconds for each step (Documents and the kept key, then the server), and the
new page starts at the sign-in even when the server did not answer.

- Before the first step, the browser remembers the open sign-out: the session's id, which signs nobody in. It
  is in `localStorage` for all tabs, so after a new sign-in in one tab the others mean that session too.
- The next start, and the next sign-in, sends it again before anything else; until the server confirms it, the
  app starts at the sign-in.
- The request names the session it means, and the server ends only that one, so a new sign-in stays, also one
  that came back from the company's identity provider.
- Where the browser refuses `localStorage`, a later start asks the server as usual.

### What the browser forgets

“Sign out” and signing out after inactivity also clear at once what the browser kept of the account
(`src/auth/account-data.ts`):

- the copy for reading without a network, recent searches, ignored contact suggestions, what the bell has
  shown, folded mailboxes and folders, and files shared with Kontext but not sent yet;
- this browser's push subscription and the notifications shown; the next sign-in subscribes again;
- the browser's cache of attachments, files and photos, with the server's answer
  ([`Clear-Site-Data: "cache"`](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Clear-Site-Data):
  Chrome, Safari 17, Firefox 138); the app itself is in the service worker's cache and stays.

Sending an open sign-out again clears all this once more, as another tab may have kept something in between; a
file just shared that this page opens after the sign-in stays.

A session that ended elsewhere or expired leaves all this, except the copy for reading without a network,
which goes too. Settings such as theme, language, sorting and hidden Birthdays and Tasks due stay, and so does
who has seen the [tour](app.md#einfuhrung-beim-ersten-start).

Private answers also carry `Vary: Cookie` (`server/headers.ts`), so a cached one only counts for the session
that loaded it; answers under `/api` that say nothing about caching get `no-store`.

### Tokens at Stalwart

When a session ends (signing out, “Sign out” under Access, a revoked app password or a disconnected agent,
the company admin ending all sessions of a person), the server first revokes its refresh token at Stalwart
(RFC 7009, `/auth/revoke`, `Grants.end` in `server/auth.ts`).

- This ends the grant in Stalwart along with all tokens; without it, it would stay in the list of grants until
  the refresh token expires, even though nobody has it anymore.
- The server waits for this for at most 10 seconds, also when several sessions end at once; if it fails or
  takes longer, the session ends anyway (`server/end-grant.ts`).

If Stalwart rejects an access token that has not yet expired (401), it no longer knows the grant – for example
after the migration to a new Stalwart (0.16 to 1.0) or a restore. Kontext then forgets the grant
(`Grants.forget`) and ends the session: the proxy answers “Anmeldung abgelaufen” (session expired), mail push
stops for this session (`server/push/mail-watch.ts`). If the proxy only passed the 401 on, the app would keep
trying with the same token, and Stalwart would block the person's address after a few failed attempts (it is
passed along via `X-Forwarded-For`).

## Access { #zugange }

*Settings → Access* shows in one place who and what accesses the account:

- **Signed-in browsers** from Better Auth's session table (`/api/access/sessions`, `server/access/`): browser
  and system from the user agent, IP address, signed in since and last active (the last renewal of the
  Stalwart token, about hourly when in use).
    - The sessions behind app passwords and agents do not count, they have their own sections, nor do expired
      ones: Better Auth only deletes a session when its cookie comes back once more, and a cookie that expired
      with it never comes back.
    - You can sign out any other session of the person or all others at once, which also [signs the person out
      of Documents](architecture-modules.md#dokumente); your own ends with “Sign out” in the menu. With
      Documents, “Sign out all others” is there even if no other browser is listed.
    - Better Auth's own routes for ending sessions are off (`DISABLED_PATHS` in `server/auth.ts`), also OpenID
      Connect's, so the discovery document for Documents names no `end_session_endpoint`.
- **Other programs:** Stalwart's grants (`x:OAuthGrant`, new in 1.0) for programs that sign
  in directly to Stalwart via OAuth. Every user may read and delete their own
  (`sysOAuthGrant*` is part of the default permissions, `crates/common/src/auth/permissions.rs`), so
  the app asks Stalwart itself (`src/jmap/oauth-grants.ts`). Deleting ends the access and
  refresh tokens immediately. Kontext's own grants (client `kontext`) are missing here: those are the
  browsers above, whose grant Kontext cannot match because Stalwart's tokens are encrypted.
- **App passwords, AI agents, other mailboxes:** the existing lists, with “Manage” leading to
  the respective section.

## Passkeys { #passkeys }

Stalwart stores passkeys (WebAuthn) since 1.1.0, alongside the password (`x:Passkey`,
`crates/jmap/src/registry/mapping/passkey.rs`); Better Auth still only holds the sessions. So there is no
second list next to Stalwart's accounts, and as soon as mail programs sign in to Stalwart via OAuth
([Roadmap](https://github.com/Speicherstadt/kontext/blob/main/ROADMAP.md)), the passkeys work there too.

### Signing in with a passkey

`signInWithPasskey` in `src/auth/auth.tsx`:

1. The app gets a challenge from Stalwart via the server (`POST /api/auth/sign-in/stalwart/passkey-options` →
   `/api/auth` with `type: "passkeyOptions"`).
2. The browser has the passkey sign it (`navigator.credentials.get`, without a list of keys: the browser
   offers what it has for the site).
3. The app sends the response to `POST /api/auth/sign-in/stalwart`.
4. The server passes it on to Stalwart as `authCodePasskey` with the same authorization request as for the
   password (`server/stalwart.ts`); from there it continues as [above](#anmeldung).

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
  ([Encryption](encryption.md#mit-passkey-entsperren)).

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
[Documents](architecture-modules.md#dokumente), and via OAuth 2.1 for AI agents, see
[Agents (MCP)](architecture-modules.md#agenten-mcp). Both share one provider (Better Auth allows only one,
`server/oidc/provider.ts`). Kontext syncs the name Schreibzeug sees with the sender name in Stalwart on every
sign-in.

## Sign-in with a company account { #anmeldung-uber-firmenkonto }

With Stalwart Enterprise, the employees of a domain sign in with the company's provider (Entra ID, Google,
Keycloak; [Company admin](company.md#sso), [Setup](installation-enterprise.md#sso-entra-id)).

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
  [second step](#anmeldung); they are renewed and revoked at the provider (`server/sso/grants.ts`, RFC 7009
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

## Protection of sessions and requests { #schutz-der-sitzung }

- **Guessing passwords:** All sign-ins reach Stalwart from the Kontext server's single address, so
  the server throttles guessing itself: 10 failed attempts per login name in 15 minutes, also for
  CalDAV. “jonas” and “jonas@firma.de” count together, and the same wrong password again does not
  count anew – so a phone with an old password does not lock out a whole office. The server is on
  Stalwart's list of allowed IPs, otherwise Stalwart would ban it.
- **Stalwart outage:** the session stays while Stalwart does not respond; a token that Stalwart rejects
  [ends it](#sitzungsende).
- **Requests from other pages:** Anything that changes something with the session cookie (POST, PUT,
  PATCH, DELETE) must come from Kontext's own pages (`Sec-Fetch-Site`, otherwise `Origin` or
  `Referer`; `server/csrf.ts` via `@speicherstadt/auth-security/origin`) – otherwise a page under
  the same domain, such as Schreibzeug, could send requests with the cookie. Better Auth checks the
  origin of the requests under `/api/auth` itself. Signing out also ends the Stalwart and Documents sessions,
  so it checks the origin before doing anything (`server/wiring/sign-in.ts`).
- **Client IP addresses** for rate limits and `X-Forwarded-For` to Stalwart are resolved only through
  trusted proxies (`server/client-ip.ts` via `@speicherstadt/auth-security/client-ip`, configurable
  with `TRUSTED_PROXIES`).
- **Better Auth** runs with the shared security baseline (`server/auth.ts` via
  `@speicherstadt/auth-baseline`): rate limits, blocked account routes, no implicit account linking
  or provider tokens in Better Auth's account table or cookies, single-line error logging.
- **Frames:** No foreign frame may show Kontext (`frame-ancestors 'self'`).
