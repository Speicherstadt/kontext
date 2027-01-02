/**
 * Sign-in: the database, Better Auth with the Stalwart grants, the company account (SSO) and
 * Dokumente (Schreibzeug) as a client of Kontext's sign-in; and the routes under /api/auth.
 */

import { oauthProviderOpenIdConfigMetadata } from "@better-auth/oauth-provider";
import { createOriginCheck } from "@speicherstadt/auth-security/origin";
import { eq } from "drizzle-orm";
import type { Hono } from "hono";
import { createAccessRoutes } from "../access/routes";
import { createSessionStore } from "../access/store";
import { type Auth, createAuth, createGrants, type Grants } from "../auth";
import { withClientIp } from "../client-ip";
import { createSealer } from "../crypto";
import { type Db, openDatabase, schema } from "../db";
import { createSchreibzeug, type Person, type Schreibzeug } from "../documents/schreibzeug";
import { endGrant } from "../end-grant";
import type { Env } from "../env";
import { registerClient, type SchreibzeugClient, schreibzeugClientOf } from "../oidc/provider";
import { createSecondStepGate, withSecondStep } from "../second-step-gate/gate";
import { createNameOf } from "../session-info";
import { createProviderGrants } from "../sso/grants";
import { createDiscoveryCache } from "../sso/oidc";
import { createSsoStore } from "../sso/store";
import { REVOKE_TIMEOUT_MS } from "../stalwart";

/** Schreibzeug's API for the server, with tokens signed by Kontext's keys for its address. */
const createSchreibzeugOf = (env: Env, auth: Auth, client: SchreibzeugClient): Schreibzeug => {
  const schreibzeug = createSchreibzeug({
    url: client.url,
    issuer: `${env.BETTER_AUTH_URL.replace(/\/+$/, "")}/api/auth`,
    sign: async (payload) => (await auth.api.signJWT({ body: { payload } })).token,
  });
  // Only a note: Schreibzeug may start after Kontext.
  void schreibzeug.reachable().then((reachable) => {
    if (!reachable) console.warn(`Schreibzeug antwortet nicht: ${client.url}`);
  });
  return schreibzeug;
};

export const createSignIn = async (env: Env) => {
  const db = openDatabase(env.DATABASE_PATH);
  // Sign-in with the company account (Stalwart Enterprise): the provider's client and documents.
  const ssoStore = createSsoStore(db, await createSealer(env.BETTER_AUTH_SECRET, "sso"));
  const ssoDiscovery = createDiscoveryCache();
  const gate = createSecondStepGate(db);
  const grants = withSecondStep(
    createGrants(
      db,
      await createSealer(env.BETTER_AUTH_SECRET, "stalwart-grant"),
      env.STALWART_URL,
      undefined,
      undefined,
      createProviderGrants(ssoStore, ssoDiscovery),
    ),
    gate,
  );
  const auth = createAuth(env, db, grants, createNameOf(env), undefined, {
    store: ssoStore,
    discovery: ssoDiscovery,
  });
  const schreibzeug = schreibzeugClientOf(env);
  if (schreibzeug) await registerClient(db, schreibzeug);
  const documents = schreibzeug ? createSchreibzeugOf(env, auth, schreibzeug) : null;
  return { db, ssoStore, gate, grants, auth, documents };
};

export type SignIn = Awaited<ReturnType<typeof createSignIn>>;

/** Runs after sessions ended, and with them their notifications (push_subscriptions). */
export type SessionsEnded = () => void;

/**
 * Meldet eine Person in Dokumente überall ab, wenn es Dokumente gibt. Ein Fehler steht nur im Log:
 * Das Abmelden bei Kontext gilt trotzdem, und createSchreibzeug wiederholt es selbst.
 */
export const signOutOfDocuments = async (
  documents: Schreibzeug | null,
  { id, email, name }: Person,
): Promise<void> => {
  await documents
    ?.endSessions({ id, email, name })
    .catch((error: Error) => console.warn(`Dokumente: Abmelden von ${email}: ${error.message}`));
};

/**
 * Ends all Kontext sessions of a user and their grants at Stalwart. With Dokumente its sessions
 * end too, as Schreibzeug never asks Kontext again once someone is signed in there.
 */
export const endSessionsOf =
  (
    db: Db,
    grants: Pick<Grants, "end">,
    documents: Schreibzeug | null,
    timeoutMs = REVOKE_TIMEOUT_MS,
    sessionsEnded: SessionsEnded = () => undefined,
  ) =>
  async (email: string) => {
    const [found] = await db.select().from(schema.user).where(eq(schema.user.email, email));
    if (!found) return;
    const sessions = await db
      .select({ id: schema.session.id })
      .from(schema.session)
      .where(eq(schema.session.userId, found.id));
    await Promise.all(sessions.map(({ id }) => endGrant(grants, id, timeoutMs)));
    await db.delete(schema.session).where(eq(schema.session.userId, found.id));
    sessionsEnded();
    await signOutOfDocuments(documents, found);
  };

/** Die Sitzung, die ein nachgeholtes Abmelden meint (catchUpSignOut in src/auth/auth.tsx). */
const meantSession = async (request: Request): Promise<string | null> => {
  const body = (await request
    .clone()
    .json()
    .catch(() => null)) as { session?: unknown } | null;
  return typeof body?.session === "string" ? body.session : null;
};

/**
 * Meldet nach dem Abmelden anderer Browser auch in Dokumente ab. Die Antwort wartet darauf nicht: Die
 * Sitzungen in Kontext sind schon beendet, und was Dokumente meldet, erfährt die Person ohnehin nicht.
 */
const afterEndingOthers =
  ({ db, documents }: Pick<SignIn, "db" | "documents">, sessionsEnded: SessionsEnded) =>
  async (userId: string): Promise<void> => {
    sessionsEnded();
    if (!documents) return;
    const [person] = await db.select().from(schema.user).where(eq(schema.user.id, userId));
    if (person) void signOutOfDocuments(documents, person);
  };

/**
 * Discovery für Dokumente ohne `end_session_endpoint`: Die Adresse ist aus (DISABLED_PATHS in
 * server/auth.ts), oauth-provider nennt sie aber immer (oidcServerMetadata). Better Auth in Dokumente
 * schickte den Browser beim Abmelden sonst dorthin (generic-oauth, createEndSessionURL).
 */
const discoveryOf = (auth: Auth) => {
  const discovery = oauthProviderOpenIdConfigMetadata(auth);
  return async (request: Request): Promise<Response> => {
    const response = await discovery(request);
    const { end_session_endpoint: _off, ...named } = await response.json();
    return Response.json(named, { headers: response.headers });
  };
};

/** The routes of the sign-in: discovery for Dokumente, signing out, the own sessions, Better Auth. */
export const mountSignIn = (
  app: Hono,
  {
    db,
    grants,
    auth,
    documents,
    sessionsEnded = () => undefined,
  }: SignIn & { sessionsEnded?: SessionsEnded },
  timeoutMs = REVOKE_TIMEOUT_MS,
) => {
  if (documents) {
    // Better Auth keeps discovery server-only; Schreibzeug reads it here (issuer + well-known path).
    const discovery = discoveryOf(auth);
    app.get("/api/auth/.well-known/openid-configuration", (c) => discovery(c.req.raw));
  }
  // Signing out ends the session's grant at Stalwart too, so it leaves the person's list there.
  // It signs out of Dokumente as well, also when its frame was not open since the last reload (the
  // frame's own "logout" reaches only an open one): Schreibzeug never asks Kontext again once
  // someone is signed in there, and the next person at this browser would be them.
  //
  // Better Auth prüft die Herkunft selbst, aber erst in seinem Handler; was davor geschieht, braucht
  // dieselbe Prüfung. Hier in der Route, damit sie für jede Schreibweise des Pfads gilt.
  const checkOrigin = createOriginCheck({
    allowed: [auth.options.baseURL],
    withoutOrigin: "deny",
  });
  app.post("/api/auth/sign-out", async (c) => {
    if (!checkOrigin(c.req.raw).ok) {
      return c.json({ error: "Anfrage von einer fremden Seite abgelehnt" }, 403);
    }
    const session = await auth.api.getSession({ headers: c.req.raw.headers });
    // Nachgeholt gilt das Abmelden nur der Sitzung von damals, nicht einer neuen Anmeldung.
    const meant = await meantSession(c.req.raw);
    if (session && meant !== null && meant !== session.session.id) {
      return c.json({ success: true });
    }
    if (session) {
      await endGrant(grants, session.session.id, timeoutMs);
      await signOutOfDocuments(documents, session.user);
    }
    const response = await auth.handler(withClientIp(c.req.raw));
    if (session) sessionsEnded();
    // Eine späte Antwort soll nicht das Cookie einer neuen Anmeldung löschen. Ist es noch das alte,
    // räumt es die nächste Frage nach der Sitzung ab (get-session in better-auth).
    if (meant !== null) response.headers.delete("set-cookie");
    // Anhänge, Dateien und Fotos aus dem Cache des Browsers; die App selbst liegt im Service Worker.
    if (response.ok) response.headers.set("clear-site-data", '"cache"');
    return response;
  });
  app.route(
    "/api/access",
    createAccessRoutes({
      sessions: createSessionStore(
        db,
        (id) => endGrant(grants, id, timeoutMs),
        afterEndingOthers({ db, documents }, sessionsEnded),
      ),
      sessionOf: async (request) => {
        const found = await auth.api.getSession({ headers: request.headers });
        return found ? { id: found.session.id, userId: found.user.id } : null;
      },
    }),
  );
  app.on(["GET", "POST"], "/api/auth/*", (c) => auth.handler(withClientIp(c.req.raw)));
};
