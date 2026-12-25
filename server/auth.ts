/**
 * Sign-in with Better Auth; the users and passwords stay in Stalwart.
 *
 * The plugin `stalwartSignIn` adds POST /api/auth/sign-in/stalwart: it checks e-mail, password
 * and (if the account has two-factor sign-in) the code at Stalwart, or a passkey's answer to
 * Stalwart's challenge (POST /api/auth/sign-in/stalwart/passkey-options hands one out), keeps
 * Stalwart's tokens for the new session and sets Better Auth's session cookie. The passkeys live
 * in Stalwart (since 1.1.0), beside the password, so mail programs signing in there use them too.
 * With Stalwart Enterprise a domain may sign in with the company's identity provider instead
 * (sso/sign-in.ts); those sessions keep the provider's tokens, renewed at the provider.
 */
import { withBaseline } from "@speicherstadt/auth-baseline";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError, createAuthEndpoint } from "better-auth/api";
import type { BetterAuthPlugin } from "better-auth/types";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { CLIENT_IP_HEADER } from "./client-ip";
import type { Sealer } from "./crypto";
import { type Db, schema } from "./db";
import type { Env } from "./env";
import { attemptOf, createLoginFailures, type FailureLimit, loginKey } from "./failures";
import { providerPlugins } from "./oidc/provider";
import { type GrantOrigin, type NameOf, openSession } from "./open-session";
import { provenSecondStep, type SecondStep } from "./second-step";
import { createSecondStepGate, type SecondStepGate } from "./second-step-gate/gate";
import { type SsoSignInDeps, ssoSignIn } from "./sso/sign-in";
import {
  type Credentials,
  loginAtStalwart,
  passkeyOptionsAtStalwart,
  type RefreshResult,
  refreshAtStalwart,
  revokeAtStalwart,
  type StalwartTokens,
} from "./stalwart";
import { stalwartUnavailable } from "./stalwart-away";

const DAY = 24 * 60 * 60;

/** Better Auth's own routes Kontext does not use (they would bypass Stalwart or Dokumente). */
export const DISABLED_PATHS = [
  "/update-user",
  "/change-email",
  "/change-password",
  "/set-password",
  "/delete-user",
  "/token",
  // Eine Sitzung endet nur über Kontexts Wege (wiring/sign-in.ts, access/routes.ts), damit auch der
  // Zugang bei Stalwart und Dokumente davon erfahren. Aufrufe über auth.api gehen weiter.
  "/revoke-session",
  "/revoke-sessions",
  "/revoke-other-sessions",
  "/oauth2/end-session",
  "/oauth2/end-session/confirm",
] as const;

/**
 * Tokens of the company's identity provider (sso/grants.ts): a session signed in with the company
 * account holds the provider's tokens, which Stalwart takes as the bearer; they are renewed and
 * revoked at the provider, not at Stalwart.
 */
export type ProviderGrants = {
  refresh: (issuer: string, refreshToken: string) => Promise<RefreshResult>;
  revoke: (issuer: string, refreshToken: string) => Promise<boolean>;
};

/** Stores and renews the Stalwart tokens of a session (or the identity provider's, `issuer`). */
export const createGrants = (
  db: Db,
  sealer: Sealer,
  stalwartUrl: string,
  refresh = refreshAtStalwart,
  revoke = revokeAtStalwart,
  provider?: ProviderGrants,
) => {
  const save = async (sessionId: string, tokens: StalwartTokens, origin: GrantOrigin = {}) => {
    const row = {
      sessionId,
      accessToken: await sealer.seal(tokens.accessToken),
      refreshToken: await sealer.seal(tokens.refreshToken),
      accessExpiresAt: tokens.accessExpiresAt,
      issuer: origin.issuer ?? null,
      secondStep: origin.secondStep ?? null,
      updatedAt: new Date(),
    };
    await db
      .insert(schema.stalwartGrant)
      .values(row)
      .onConflictDoUpdate({ target: schema.stalwartGrant.sessionId, set: row });
  };

  /**
   * A valid access token for the session, refreshed when needed; null means sign in again. Throws
   * (`isStalwartUnavailable`) while Stalwart does not answer as it should: the session stays.
   */
  const accessToken = async (sessionId: string): Promise<string | null> => {
    const [row] = await db
      .select()
      .from(schema.stalwartGrant)
      .where(eq(schema.stalwartGrant.sessionId, sessionId));
    if (!row) return null;
    if (row.accessExpiresAt.getTime() > Date.now()) return sealer.open(row.accessToken);
    const refreshToken = await sealer.open(row.refreshToken);
    const renewed = row.issuer
      ? await (provider?.refresh(row.issuer, refreshToken) ?? { status: "rejected" as const })
      : await refresh(stalwartUrl, refreshToken);
    // Only a refused token ends the grant; while Stalwart is down or limits Kontext, the session
    // waits and goes on once it answers again.
    if (renewed.status === "unavailable") throw stalwartUnavailable();
    if (renewed.status === "rejected") {
      await db.delete(schema.stalwartGrant).where(eq(schema.stalwartGrant.sessionId, sessionId));
      return null;
    }
    await save(sessionId, renewed.tokens, { issuer: row.issuer, secondStep: row.secondStep });
    return renewed.tokens.accessToken;
  };

  /**
   * Before a session ends: its grant at Stalwart ends too. Otherwise it stays in the person's list
   * of grants until the refresh token runs out, although no one holds the token any more.
   */
  const end = async (sessionId: string): Promise<void> => {
    const [row] = await db
      .select({
        refreshToken: schema.stalwartGrant.refreshToken,
        issuer: schema.stalwartGrant.issuer,
      })
      .from(schema.stalwartGrant)
      .where(eq(schema.stalwartGrant.sessionId, sessionId));
    if (!row) return;
    const refreshToken = await sealer.open(row.refreshToken);
    if (row.issuer) await provider?.revoke(row.issuer, refreshToken);
    else await revoke(stalwartUrl, refreshToken);
    await db.delete(schema.stalwartGrant).where(eq(schema.stalwartGrant.sessionId, sessionId));
  };

  /**
   * Stalwart refused the access token although it has not run out: it no longer knows the grant
   * (a move to a new Stalwart, a restore). Nothing to revoke there; the session signs in again.
   */
  const forget = async (sessionId: string): Promise<void> => {
    await db.delete(schema.stalwartGrant).where(eq(schema.stalwartGrant.sessionId, sessionId));
  };

  /** The second step the session signed in with; null when none is proven. */
  const secondStep = async (sessionId: string): Promise<SecondStep | null> => {
    const [row] = await db
      .select({ secondStep: schema.stalwartGrant.secondStep })
      .from(schema.stalwartGrant)
      .where(eq(schema.stalwartGrant.sessionId, sessionId));
    return row?.secondStep ?? null;
  };

  return { save, accessToken, end, forget, secondStep };
};

export type Grants = ReturnType<typeof createGrants>;

/** The signed authorization request when the sign-in is for an OAuth client (Schreibzeug, an agent). */
const oauthQuery = z.string().max(8192).optional();

/** base64url, as WebAuthn's buffers travel (the limits are Stalwart's, assertion.rs). */
const encoded = (max: number) =>
  z
    .string()
    .max(max)
    .regex(/^[A-Za-z0-9_-]*$/);

const passwordBody = z.object({
  email: z.string().trim().min(3).max(320),
  password: z.string().min(1).max(1024),
  code: z
    .string()
    .trim()
    .regex(/^\d{6,8}$/)
    .optional(),
  oauth_query: oauthQuery,
});

const passkeyBody = z.object({
  passkey: z.object({
    rawId: encoded(1400).min(1),
    response: z.object({
      clientDataJSON: encoded(6000).min(1),
      authenticatorData: encoded(6000).min(1),
      signature: encoded(1400).min(1),
      userHandle: encoded(200).optional(),
    }),
  }),
  oauth_query: oauthQuery,
});

const signInBody = z.union([passwordBody, passkeyBody]);

/** The credentials for Stalwart, without what is only Kontext's business. */
const credentialsOf = (body: z.infer<typeof signInBody>): Credentials =>
  "passkey" in body
    ? { passkey: body.passkey }
    : { email: body.email, password: body.password, code: body.code };

export type { NameOf };

const stalwartSignIn = (
  stalwartUrl: string,
  grants: Grants,
  nameOf: NameOf,
  failures: FailureLimit,
  gate: Pick<SecondStepGate, "wouldLock">,
) =>
  ({
    id: "stalwart-sign-in",
    endpoints: {
      signInStalwart: createAuthEndpoint(
        "/sign-in/stalwart",
        { method: "POST", body: signInBody },
        async (ctx) => {
          // Per login name, on top of Better Auth's limit per address (failures.ts). A passkey
          // names no login; its tries count per address, here and in Stalwart's fail2ban.
          const login = "email" in ctx.body ? loginKey(ctx.body.email) : null;
          if (login && failures.blocked(login)) {
            throw new APIError("TOO_MANY_REQUESTS", {
              message: "Zu viele Fehlversuche. Bitte in einer Viertelstunde erneut versuchen.",
            });
          }
          const credentials = credentialsOf(ctx.body);
          const result = await loginAtStalwart(stalwartUrl, credentials);
          // No verdict on the password: counts against nobody.
          if (result.status === "unavailable") {
            throw new APIError("SERVICE_UNAVAILABLE", {
              message: "Der Mailserver antwortet gerade nicht. Bitte gleich erneut versuchen.",
            });
          }
          if (result.status === "failed") {
            if (login && "password" in ctx.body)
              failures.failed(login, await attemptOf(ctx.body.password, ctx.body.code));
            throw new APIError("UNAUTHORIZED", { message: "Anmeldung fehlgeschlagen" });
          }
          // The code is still to come: only a whole sign-in clears the count, or sending the
          // password alone between wrong codes would let them be guessed without end.
          if (result.status === "mfa") return ctx.json({ status: "mfa" as const });
          if (login) failures.cleared(login);
          const { tokens } = result;
          const secondStep = await provenSecondStep(stalwartUrl, credentials, tokens.accessToken);
          // Mit `oauth_query` gäbe die Antwort schon einen Code für Dokumente oder einen Agenten heraus,
          // bevor eine Sperre greift (Hook in @better-auth/oauth-provider). Die App meldet dann ohne
          // die Anfrage an und führt zur Einrichtung (src/auth/auth.tsx).
          if (ctx.body.oauth_query && (await gate.wouldLock(secondStep))) {
            await revokeAtStalwart(stalwartUrl, tokens.refreshToken);
            throw new APIError("FORBIDDEN", {
              message: "Ihre Firma verlangt eine zweite Stufe bei der Anmeldung.",
              code: "second-step-required",
            });
          }
          const opened = await openSession(ctx, { stalwartUrl, grants, nameOf }, tokens, {
            secondStep,
          });
          return ctx.json({ status: "ok" as const, ...opened });
        },
      ),
      /** A challenge for the browser to sign with a passkey; 404 when Stalwart offers none. */
      passkeyOptionsStalwart: createAuthEndpoint(
        "/sign-in/stalwart/passkey-options",
        { method: "POST" },
        async (ctx) => {
          const options = await passkeyOptionsAtStalwart(stalwartUrl);
          if (!options) throw new APIError("NOT_FOUND", { message: "Keine Passkeys" });
          return ctx.json(options);
        },
      ),
    },
  }) satisfies BetterAuthPlugin;

export const createAuth = (
  env: Env,
  db: Db,
  grants: Grants,
  nameOf: NameOf,
  failures: FailureLimit = createLoginFailures(),
  /** Sign-in with the company account (Stalwart Enterprise, sso/sign-in.ts); off without it. */
  sso?: Omit<SsoSignInDeps, "stalwartUrl" | "publicUrl" | "grants" | "nameOf">,
  gate: Pick<SecondStepGate, "wouldLock"> = createSecondStepGate(db),
) =>
  betterAuth(
    withBaseline(
      {
        baseURL: env.BETTER_AUTH_URL,
        basePath: "/api/auth",
        secret: env.BETTER_AUTH_SECRET,
        database: drizzleAdapter(db, { provider: "sqlite", schema }),
        // Passwords belong to Stalwart; Better Auth only keeps the sessions.
        emailAndPassword: { enabled: false },
        // Name and address come from Stalwart at each sign-in; nobody changes them here, or a person
        // could take a colleague's name into Schreibzeug's tokens. /token would hand out JWTs signed
        // with the provider's keys to any session.
        disabledPaths: [...DISABLED_PATHS],
        session: { expiresIn: 90 * DAY, updateAge: DAY },
        rateLimit: {
          storage: "memory",
          // Standard bleibt 20/min aus auth-baseline; nur Tests mit hohem SIGN_IN_PER_MINUTE dürfen höher.
          max: Math.max(20, env.SIGN_IN_PER_MINUTE),
          customRules: {
            "/sign-in/stalwart": { window: 60, max: env.SIGN_IN_PER_MINUTE },
            "/sign-in/stalwart/passkey-options": { window: 60, max: env.SIGN_IN_PER_MINUTE },
            "/sign-in/sso": { window: 60, max: env.SIGN_IN_PER_MINUTE },
            "/sign-in/sso/check": { window: 60, max: env.SIGN_IN_PER_MINUTE * 3 },
            "/sso/callback": { window: 60, max: env.SIGN_IN_PER_MINUTE },
            // Asked on every app start; a 429 there would look like being signed out.
            "/get-session": false,
          },
        },
        advanced: {
          useSecureCookies: env.BETTER_AUTH_URL.startsWith("https://"),
        },
        plugins: [
          stalwartSignIn(env.STALWART_URL, grants, nameOf, failures, gate),
          ...(sso
            ? [
                ssoSignIn({
                  ...sso,
                  stalwartUrl: env.STALWART_URL,
                  publicUrl: env.BETTER_AUTH_URL,
                  grants,
                  nameOf,
                }),
              ]
            : []),
          // Kontext signs people in to Schreibzeug and agents to /mcp (oidc/provider.ts).
          ...providerPlugins(env.BETTER_AUTH_URL),
        ],
      },
      { clientIpHeader: CLIENT_IP_HEADER },
    ),
  );

export type Auth = ReturnType<typeof createAuth>;
