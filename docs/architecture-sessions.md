---
title: "Sessions, access and protection"
description: >-
  How Kontext ends sessions, what the browser forgets, access for other programs and how sessions and
  requests are protected.
---

# Sessions and access

How a session ends, which other ways of access exist and how requests are protected.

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
stops for this session (`server/push/mail-watch.ts`).

If the proxy only passed the 401 on, the app would keep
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
      of Documents](architecture-documents.md#dokumente); your own ends with “Sign out” in the menu. With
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
- **Content Security Policy:** The server sets the app's Content Security Policy itself; Caddy only adds it where a
  response has none of its own. It does not allow `'unsafe-eval'`; that is why Zod runs without JIT
  (`z.config({ jitless: true })` in `src/lib/zod.ts`, the app takes `z` only from there), otherwise the browser
  would log a violation in the console on Zod's probe with `new Function`.
