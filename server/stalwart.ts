/**
 * Signing in at Stalwart with its OAuth endpoints, without a browser redirect: the server sends
 * the credentials with the authorization request to /api/auth (authorization code with PKCE) and
 * swaps the code from the redirect it gets back at /auth/token. Source:
 * crates/http/src/auth/oauth/auth.rs (LoginRequest, LoginResponse), authorize.rs
 * (validate_authorization) and token.rs in stalwartlabs/stalwart v1.1.0.
 *
 * The credentials are a password (with the code of the authenticator app) or, since Stalwart
 * 1.1.0, a passkey: the browser signs Stalwart's challenge (`passkeyOptions`) and the server hands
 * the assertion on as `authCodePasskey`. Stalwart checks it against its public URL
 * (`PasskeyRp::from_issuer` in crates/common/src/auth/passkey/mod.rs), which is Kontext's address
 * (STALWART_PUBLIC_URL in deploy/compose.yaml), so the browser signs on Kontext's own page.
 *
 * Stalwart 1.0 only takes clients it knows (crates/common/src/auth/oauth/client.rs,
 * resolve_oauth_client): Kontext is registered there as the OAuth client `kontext` with this
 * redirect URI and the scope `full` (docs/installation-stalwart.md, dev/stalwart.ts). The person signs in
 * in Kontext, so the consent Stalwart asks every registered client for is given with the request.
 */
import { z } from "zod";
import { toBase64url } from "../src/lib/bytes";
import { randomSecret } from "./secrets";

/** Stalwart only needs the redirect URI to be registered and to match; nothing is opened. */
export const CLIENT_ID = "kontext";
export const REDIRECT_URI = "https://kontext.invalid/oauth";

/**
 * All the rights of the account, as the first-party client of Stalwart 1.0.2 had them: the settings
 * need `x:AccountSettings`, `x:AccountPassword` and `x:OAuthGrant` beside mail, calendars,
 * contacts and files. Since Stalwart 1.0.3 a registered client gets only the scopes it asks for
 * and its OAuthClient allows (crates/common/src/auth/oauth/scope.rs, client.rs `granted_scopes`).
 */
export const SCOPE = "urn:stalwart:oauth:scope:full";

/** Where the admin is pointed when Stalwart refuses Kontext as a client (server/setup-stalwart.ts). */
const SETUP_HINT =
  "Der Einrichtungsbefehl `bun server/setup-stalwart.ts` im Kontext-Container ergänzt das (docs/installation.md, Einrichtungsbefehl).";

export type StalwartTokens = { accessToken: string; refreshToken: string; accessExpiresAt: Date };

/** A passkey's answer to Stalwart's challenge, as the browser gives it (PasskeyAssertion). */
export type PasskeyAssertion = {
  rawId: string;
  response: {
    clientDataJSON: string;
    authenticatorData: string;
    signature: string;
    userHandle?: string;
  };
};

export type Credentials =
  | { email: string; password: string; code?: string }
  | { passkey: PasskeyAssertion };

/** What the browser needs to ask for a passkey (LoginResponse::PasskeyOptions). */
export type PasskeyOptions = { challenge: string; rpId: string; timeout: number };

export type LoginResult =
  | { status: "ok"; tokens: StalwartTokens }
  | { status: "mfa" }
  | { status: "failed" }
  /** Stalwart did not answer as it should: no verdict on the password. */
  | { status: "unavailable" };

const loginResponse = z.discriminatedUnion("type", [
  z.object({ type: z.literal("authenticated"), location: z.string() }),
  z.object({ type: z.literal("mfaRequired") }),
  z.object({ type: z.literal("failure") }),
  /** The password has expired (Stalwart refuses it to grants without `full` or `security`). */
  z.object({ type: z.literal("expired") }),
  /**
   * The authorization request itself was refused, e.g. Kontext is not registered as a client.
   * Up to 1.2 with `description`, since 1.3 with `reason` and an optional `detail`
   * (LoginResponse::Invalid in crates/http/src/auth/oauth/auth.rs).
   */
  z.object({
    type: z.literal("invalid"),
    error: z.string().optional(),
    reason: z.string().optional(),
    detail: z.string().optional(),
    description: z.string().optional(),
  }),
  /** Refused after the client was known, as an error on the redirect (authorize.rs). */
  z.object({ type: z.literal("redirect"), location: z.string() }),
  /** A passkey Stalwart does not know (deleted, or from another server). */
  z.object({ type: z.literal("passkeyUnknown") }),
]);

const passkeyOptionsResponse = z.object({
  type: z.literal("passkeyOptions"),
  challenge: z.string(),
  rpId: z.string(),
  timeout: z.number(),
});

const tokenResponse = z.object({
  access_token: z.string(),
  refresh_token: z.string().optional(),
  expires_in: z.number(),
});

const pkce = async () => {
  const verifier = randomSecret(48);
  const challenge = toBase64url(
    await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)),
  );
  return { verifier, challenge };
};

const toTokens = (
  body: z.infer<typeof tokenResponse>,
  previousRefresh?: string,
): StalwartTokens => {
  const refreshToken = body.refresh_token ?? previousRefresh;
  if (!refreshToken) throw new Error("Stalwart hat keinen Refresh-Token geliefert");
  return {
    accessToken: body.access_token,
    refreshToken,
    // A minute early, so a token never runs out in the middle of a request.
    accessExpiresAt: new Date(Date.now() + (body.expires_in - 60) * 1000),
  };
};

/** Stalwart's answer at /auth/token: tokens, a token it refuses, or no answer to go by. */
type TokenAnswer =
  | { status: "ok"; body: z.infer<typeof tokenResponse> }
  | { status: "rejected" }
  | { status: "unavailable" };

const postToken = async (
  stalwartUrl: string,
  form: Record<string, string>,
): Promise<TokenAnswer> => {
  const response = await fetch(`${stalwartUrl}/auth/token`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(form),
  }).catch(() => null);
  if (!response) return { status: "unavailable" };
  if (response.ok) return { status: "ok", body: tokenResponse.parse(await response.json()) };
  // RFC 6749 5.2: an invalid grant is a 400 (401 for the client); a ban (403), a limit (429) or
  // a server error says nothing about the token.
  return response.status === 400 || response.status === 401
    ? { status: "rejected" }
    : { status: "unavailable" };
};

/** The authorization request (RFC 6749 4.1.1, RFC 7636) Stalwart checks the sign-in against. */
const authorizationQuery = (challenge: string, state: string): string =>
  new URLSearchParams({
    response_type: "code",
    client_id: CLIENT_ID,
    redirect_uri: REDIRECT_URI,
    scope: SCOPE,
    state,
    code_challenge: challenge,
    code_challenge_method: "S256",
  }).toString();

/** The code from the redirect Stalwart answers with, if it is the one for this request. */
export const codeFromRedirect = (location: string, state: string): string | null => {
  const url = URL.parse(location);
  if (!url || `${url.origin}${url.pathname}` !== REDIRECT_URI) return null;
  return url.searchParams.get("state") === state ? url.searchParams.get("code") : null;
};

const postLogin = (stalwartUrl: string, body: Record<string, unknown>, signal?: AbortSignal) =>
  fetch(`${stalwartUrl}/api/auth`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    signal,
  }).catch(() => null);

/** The login request for the credentials, with the authorization request it answers. */
export const loginRequest = (credentials: Credentials, query: string): Record<string, unknown> =>
  "passkey" in credentials
    ? { type: "authCodePasskey", credential: credentials.passkey, query, consent: true }
    : {
        type: "authCode",
        accountName: credentials.email,
        accountSecret: credentials.password,
        ...(credentials.code ? { mfaToken: credentials.code } : {}),
        query,
        consent: true,
      };

/**
 * A fresh challenge for a passkey sign-in; null when Stalwart offers none (no public URL it can
 * take a relying party from) or does not answer. Each challenge is good for one try, 5 minutes
 * (PASSKEY_CHALLENGE_TTL in crates/common/src/auth/passkey/mod.rs).
 */
export const passkeyOptionsAtStalwart = async (
  stalwartUrl: string,
): Promise<PasskeyOptions | null> => {
  const response = await postLogin(stalwartUrl, { type: "passkeyOptions" });
  if (!response?.ok) return null;
  const options = passkeyOptionsResponse.safeParse(await response.json().catch(() => null));
  if (!options.success) return null;
  const { challenge, rpId, timeout } = options.data;
  return { challenge, rpId, timeout };
};

/**
 * Whether Stalwart takes the credentials right now. No grant comes of it: the authorization code it
 * answers with expires unused.
 */
export const acceptsCredentials = async (
  stalwartUrl: string,
  credentials: Credentials,
  signal: AbortSignal,
): Promise<boolean> => {
  const query = authorizationQuery((await pkce()).challenge, randomSecret(16));
  const response = await postLogin(stalwartUrl, loginRequest(credentials, query), signal);
  if (!response?.ok) return false;
  const login = loginResponse.safeParse(await response.json().catch(() => null));
  return login.success && login.data.type === "authenticated";
};

export const loginAtStalwart = async (
  stalwartUrl: string,
  credentials: Credentials,
): Promise<LoginResult> => {
  const { verifier, challenge } = await pkce();
  const state = randomSecret(16);
  const response = await postLogin(
    stalwartUrl,
    loginRequest(credentials, authorizationQuery(challenge, state)),
  );
  // A wrong password is a 200 with type "failure" (LoginResponse in
  // crates/http/src/auth/oauth/auth.rs); an HTTP error is Stalwart not answering as it should.
  if (!response?.ok) return { status: "unavailable" };
  const login = loginResponse.safeParse(await response.json().catch(() => null));
  if (!login.success) return { status: "unavailable" };
  if (login.data.type === "mfaRequired") return { status: "mfa" };
  if (
    login.data.type === "failure" ||
    login.data.type === "expired" ||
    login.data.type === "passkeyUnknown"
  )
    return { status: "failed" };
  if (login.data.type === "invalid" || login.data.type === "redirect") {
    const reason =
      login.data.type === "invalid"
        ? [login.data.reason, login.data.detail ?? login.data.description]
            .filter(Boolean)
            .join(": ") ||
          (login.data.error ?? "invalid")
        : (URL.parse(login.data.location)?.searchParams.get("error") ?? login.data.location);
    // `invalid_scope`: the client is known but does not allow `full` (authorize.rs, Stalwart 1.0.3).
    const hint =
      reason === "invalid_scope"
        ? `erlaubt der OAuth-Client "${CLIENT_ID}" den Scope "full"? ${SETUP_HINT}`
        : `ist der OAuth-Client "${CLIENT_ID}" angelegt? ${SETUP_HINT}`;
    console.warn(`Stalwart lehnt die Anmeldung für Kontext ab (${reason}); ${hint}`);
    return { status: "unavailable" };
  }
  const code = codeFromRedirect(login.data.location, state);
  if (!code) return { status: "unavailable" };

  const token = await postToken(stalwartUrl, {
    grant_type: "authorization_code",
    code,
    client_id: CLIENT_ID,
    redirect_uri: REDIRECT_URI,
    code_verifier: verifier,
  });
  if (token.status === "ok") return { status: "ok", tokens: toTokens(token.body) };
  return token.status === "rejected" ? { status: "failed" } : { status: "unavailable" };
};

export type RefreshResult =
  | { status: "ok"; tokens: StalwartTokens }
  /** The refresh token is no longer valid: sign in again. */
  | { status: "rejected" }
  /** Stalwart did not answer as it should (down, a limit, a ban): try again later. */
  | { status: "unavailable" };

/** A new access token for a refresh token. */
export const refreshAtStalwart = async (
  stalwartUrl: string,
  refreshToken: string,
): Promise<RefreshResult> => {
  const token = await postToken(stalwartUrl, {
    grant_type: "refresh_token",
    refresh_token: refreshToken,
    client_id: CLIENT_ID,
  });
  return token.status === "ok"
    ? { status: "ok", tokens: toTokens(token.body, refreshToken) }
    : token;
};

/** So lange wartet das Ende einer Sitzung auf Stalwart oder den Anmeldedienst der Firma. */
export const REVOKE_TIMEOUT_MS = 10_000;

/**
 * Ends the grant behind a token at Stalwart (RFC 7009, `/auth/revoke`), so it leaves the list of
 * the person's grants and no copy of the token works any more (handle_token_revocation in
 * crates/http/src/auth/oauth/token.rs). Best effort: whether it worked, never throws.
 */
export const revokeAtStalwart = async (stalwartUrl: string, token: string): Promise<boolean> => {
  const response = await fetch(`${stalwartUrl}/auth/revoke`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ token, client_id: CLIENT_ID }),
    // Die Anfrage endet mit dem Zeitlimit (endGrant in server/end-grant.ts).
    signal: AbortSignal.timeout(REVOKE_TIMEOUT_MS),
  }).catch(() => null);
  return Boolean(response?.ok);
};

/** Name and address of the account, from the JMAP session. */
export const whoAmI = async (
  stalwartUrl: string,
  accessToken: string,
): Promise<{ email: string }> => {
  const response = await fetch(`${stalwartUrl}/jmap/session`, {
    headers: { authorization: `Bearer ${accessToken}` },
  });
  if (!response.ok) throw new Error(`JMAP-Session: ${response.status}`);
  const session = (await response.json()) as { username: string };
  return { email: session.username };
};
