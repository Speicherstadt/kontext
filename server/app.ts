/**
 * The Kontext server: sign-in (Better Auth) under /api/auth and a pass-through of JMAP to
 * Stalwart that adds the session's Stalwart token. The browser never holds a password or token.
 * The parts are wired in `wiring/`; the order of the routes matters where their paths overlap
 * (the Firmenverwaltung before its telephony, the app's files last).
 */

import { Hono } from "hono";
import { version as packageVersion } from "../package.json";
import { createAppIdentityStore } from "./app-identity/store";
import { viewerOf } from "./chat/routes";
import { createChatStore } from "./chat/store";
import { attachClientIp, createKontextClientIp, remoteAddressOf } from "./client-ip";
import { createCsrfCheck } from "./csrf";
import type { Db } from "./db";
import { createSessionBlobs } from "./documents/blobs";
import type { MailboxFolders } from "./documents/mailboxes";
import { createDocumentsRoutes } from "./documents/routes";
import type { Env } from "./env";
import { appPolicy, withAppHeaders, withCacheRules } from "./headers";
import { createJmapProxy } from "./jmap-proxy";
import { createHub, type Hub } from "./live/hub";
import { createMailReaderRoutes } from "./live/mail-reader-routes";
import { createMailReaders } from "./live/mail-readers";
import { createLiveRoutes } from "./live/routes";
import { createPhotoRoutes } from "./photos/routes";
import type { PhotoStore } from "./photos/store";
import { createPlaceRoutes } from "./places/routes";
import { createSessionInfo } from "./session-info";
import { createAuthorityStore } from "./smime/authorities";
import { createTaskStore } from "./tasks/store";
import { mountAgents } from "./wiring/agents";
import { mountCalls } from "./wiring/calls";
import { createChat, mountChat } from "./wiring/chat";
import { mountCompany } from "./wiring/company";
import { mountEncryption } from "./wiring/encryption";
import { createLogos } from "./wiring/logos";
import {
  mountCategories,
  mountExternalAccounts,
  mountInvitations,
  mountMailHelpers,
} from "./wiring/mail";
import { mountPush } from "./wiring/push";
import { mountSecondStep, mountSecondStepGate } from "./wiring/second-step";
import { createSharedData } from "./wiring/shared-data";
import { createSignIn, mountSignIn, type SignIn } from "./wiring/sign-in";
import { mountStatic } from "./wiring/static";
import { mountDav, mountTasks } from "./wiring/tasks";

/** The app's policy on its pages and the check of the origin, also without Caddy in front. */
const guard = (app: Hono, env: Env) => {
  const resolveIp = createKontextClientIp(env.TRUSTED_PROXIES);
  app.use(async (c, next) => {
    attachClientIp(c.req.raw, resolveIp(c.req.raw.headers, remoteAddressOf(c.env, c.req.raw)));
    await next();
  });
  // The app's policy on its pages (headers.ts).
  const policy = appPolicy({ schreibzeug: env.SCHREIBZEUG_URL, livekit: env.LIVEKIT_PUBLIC_URL });
  app.use(async (c, next) => {
    await next();
    withAppHeaders(c.res.headers, policy);
    withCacheRules(c.res.headers, new URL(c.req.url).pathname);
  });
  // Changes with the session cookie only from Kontext's own pages (csrf.ts).
  const isFromOwnPage = createCsrfCheck(new URL(env.BETTER_AUTH_URL).origin);
  app.use(async (c, next) => {
    if (!isFromOwnPage(c.req.raw)) {
      return c.json({ error: "Anfrage von einer fremden Seite abgelehnt" }, 403);
    }
    await next();
  });
};

/** Dokumente (Schreibzeug) in Kontext, asked as the signed-in person with their Stalwart token. */
const mountDocuments = (
  app: Hono,
  env: Env,
  { auth, grants, documents }: SignIn,
  mailboxes: MailboxFolders | null,
) =>
  app.route(
    "/api/documents",
    createDocumentsRoutes({
      url: env.SCHREIBZEUG_URL?.replace(/\/+$/, "") ?? null,
      schreibzeug: documents,
      mailboxes,
      askerOf: async (request) => {
        const session = await auth.api.getSession({ headers: request.headers });
        const stalwartToken = session && (await grants.accessToken(session.session.id));
        if (!session || !stalwartToken) return null;
        const { id, email, name } = session.user;
        return { person: { id, email, name }, stalwartToken };
      },
      blobs: createSessionBlobs(env.STALWART_URL),
    }),
  );

/** Wer in einem gemeinsamen Postfach gerade welche Mail offen hat oder beantwortet. */
const mountMailReaders = (app: Hono, hub: Hub, session: ReturnType<typeof createSessionInfo>) => {
  const readers = createMailReaders({ hub });
  setInterval(readers.sweep, 10_000).unref();
  app.route(
    "/api/mail-readers",
    createMailReaderRoutes({ readers, accountsOf: session.accountsOf, isGroup: session.isGroup }),
  );
};

/** Wie der Server sich vorstellt, wo er selbst etwas aus dem Internet holt. */
const USER_AGENT = `Kontext/${packageVersion} (+https://github.com/Speicherstadt/kontext)`;

/** Place suggestions for an appointment's "Ort" (Photon, through the server) and contact photos. */
const mountPlacesAndPhotos = (
  app: Hono,
  env: Env,
  photos: PhotoStore,
  session: ReturnType<typeof createSessionInfo>,
) => {
  app.route(
    "/api/places",
    createPlaceRoutes({
      url: env.PLACES_URL,
      userAgent: USER_AGENT,
      accountsOf: session.accountsOf,
    }),
  );
  app.route("/api/photos", createPhotoRoutes({ store: photos, accountsOf: session.accountsOf }));
};

/** Die Logos der Absender; sie holt der Server nur, wenn die Firmenverwaltung es einschaltet. */
const logosOf = (env: Env, db: Db, changed: () => void) =>
  createLogos({
    db,
    hasCompany: Boolean(env.STALWART_ADMIN_KEY),
    userAgent: USER_AGENT,
    changed,
  });

/** JMAP, durchgereicht an Stalwart; die Sitzung liest auch der Server danach neu. */
const mountJmap = (
  app: Hono,
  proxy: ReturnType<typeof createJmapProxy>,
  session: ReturnType<typeof createSessionInfo>,
) => {
  app.get("/jmap/session", async (c) => {
    await session.forget(c.req.raw);
    return proxy(c.req.raw);
  });
  app.all("/jmap", (c) => proxy(c.req.raw));
  app.all("/jmap/*", (c) => proxy(c.req.raw));
};

export const createApp = async (env: Env) => {
  const signIn = await createSignIn(env);
  const { db, auth, grants, gate } = signIn;
  const hub = createHub();
  const { categories, snippets, snoozes, photos, logosChanged } = createSharedData(
    env,
    db,
    hub,
    gate,
  );
  const logos = logosOf(env, db, logosChanged);
  const app = new Hono();
  guard(app, env);
  mountSecondStepGate(app, signIn);
  const chat = createChat(env, db);
  app.get("/healthz", (c) => c.text("ok"));
  // Which Kontext runs here (package.json, raised by the release); the settings set it beside the
  // app the device has loaded, which the service worker may still hold from before an update.
  // Open like /healthz: the app's public files carry the version too, and their hashed names tell
  // one release from the next, so hiding it here would hide nothing.
  app.get("/api/version", (c) => c.json({ version: packageVersion }));
  // Open too: the sign-in page shows them, and the browser installs the app with them.
  const appIdentity = createAppIdentityStore(db, {
    name: env.KONTEXT_APP_NAME,
    color: env.KONTEXT_APP_COLOR,
  });
  app.get("/api/app", async (c) => c.json(await appIdentity.read()));
  mountSignIn(app, signIn);
  const smimeAuthorities = createAuthorityStore(db);
  const company = env.STALWART_ADMIN_KEY
    ? await mountCompany(app, {
        env,
        adminKey: env.STALWART_ADMIN_KEY,
        signIn,
        categories,
        senderLogos: logos.senderLogos,
        appIdentity,
        smimeAuthorities,
        chatRetention: chat.retention,
        chatPruner: chat.pruner,
      })
    : null;
  mountSecondStep(app, env, signIn, company?.secondStepSetup ?? null);
  const session = createSessionInfo(env, auth, grants);
  company?.mountPersonal(session.accountsOf);
  if (company) {
    await mountExternalAccounts(app, { env, db, grants, importer: company.importer, session });
  }
  app.route(
    "/api/live",
    createLiveRoutes({
      hub,
      viewerOf: async (request) => {
        const accounts = await session.accountsOf(request);
        return accounts && viewerOf(accounts);
      },
    }),
  );
  mountMailReaders(app, hub, session);
  const pusher = await mountPush(app, { env, db, grants, gate, infoOf: session.infoOf });
  const chatStore = createChatStore(db, chat.messages);
  const tasks = createTaskStore(db);
  /** A board got tasks the server made (telephony, CalDAV, rules): tell who sees it. */
  const tasksChanged = (accountId: string) =>
    hub.publish({ type: "tasks", accountId }, (viewer) => viewer.accountIds.includes(accountId));
  await mountCalls(app, {
    env,
    db,
    grants,
    hub,
    pusher,
    session,
    chatStore,
    messages: chat.messages,
    tasks,
    snoozes,
    tasksChanged,
  });
  mountChat(app, { db, chat, store: chatStore, hub, pusher, session });
  const taskNotices = mountTasks(app, { env, tasks, hub, pusher, session });
  mountDocuments(app, env, signIn, company?.mailboxFolders ?? null);
  const mcp = await mountAgents(app, { env, signIn, taskNotices });
  mountMailHelpers(app, { env, db, grants, snippets, snoozes, pusher, session });
  mountPlacesAndPhotos(app, env, photos, session);
  app.route("/api/logos", logos.routes(session.accountsOf));
  logos.runner.start().unref();
  mountEncryption(app, { env, db, pusher, session, smimeAuthorities });
  await mountInvitations(app, { env, grants, session });
  mountDav(app, { env, db, grants, gate, tasks, snoozes, changed: tasksChanged, signIn: mcp });
  mountCategories(app, categories, session);
  mountJmap(app, createJmapProxy(env, auth, grants, gate), session);
  if (env.STATIC_DIR) mountStatic(app, env.STATIC_DIR, appIdentity.read);
  return { app, auth, db };
};
