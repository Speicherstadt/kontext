/**
 * The demo's answers for the Kontext server's own API (/api): the sign-in, the mail categories,
 * and for every other module what a company without it set up gets (server/app.ts). Chat and
 * tasks are the server's own routes (./team.ts). Unknown paths
 * answer 404, as the server does.
 */

import { KONTEXT } from "@/lib/app-identity";
import { NO_COMPANY } from "@/mail-core/signature/choice";
import { DEV_DOMAIN } from "../../dev/config";
import packageJson from "../../package.json";
import { deviceOf } from "../../server/access/devices";
import { DEFAULT_CATEGORIES } from "../../server/categories/categories";
import {
  applyCategoryChanges,
  CATEGORIES_FULL,
  type CategoryChanges,
} from "../../server/categories/changes";
import { handleExternal } from "./external";
import { json } from "./respond";
import { accountOf, type Store, visibleAccounts } from "./store";

/** Schreibzeug's demo on GitHub Pages; its pages live after the "#". */
const SCHREIBZEUG_DEMO = "https://schreibzeug.app/demo/#/";

/** Better Auth's session, or null before anyone is signed in. */
const signedIn = (store: Store) => {
  const me = store.user ? accountOf(store, store.user) : undefined;
  if (!me) return null;
  return {
    session: { id: "demo", userId: me.id, expiresAt: "2099-01-01T00:00:00.000Z" },
    user: { id: me.id, email: me.email, name: me.fullName },
  };
};

/** Any of the seed's people, with any password: it is a demo. */
const signIn = async (store: Store, request: Request) => {
  const { email } = (await request.json()) as { email: string };
  const name = email.trim().toLowerCase().replace(`@${DEV_DOMAIN}`, "");
  const account = accountOf(store, name);
  if (!account || account.isGroup) return json({ message: "Invalid email or password" }, 401);
  store.user = account.id;
  return json({ status: "ok" });
};

const categoriesIn = (store: Store, accountId: string) =>
  store.categories.get(accountId) ?? DEFAULT_CATEGORIES;

const categoriesOf = (store: Store) =>
  Object.fromEntries(
    visibleAccounts(store).map((account) => [account.id, categoriesIn(store, account.id)]),
  );

const saveCategories = async (store: Store, request: Request, accountId: string) => {
  const changes = (await request.json()) as CategoryChanges;
  const categories = applyCategoryChanges(categoriesIn(store, accountId), changes);
  if (!categories) return json({ error: CATEGORIES_FULL }, 400);
  store.categories.set(accountId, categories);
  return json({ ok: true });
};

/** What the server answers when a module is not set up, or has nothing yet. */
const FIXED: Record<string, (store: Store) => unknown> = {
  "GET /api/second-step": () => ({
    from: null,
    locked: false,
    secondStep: null,
    email: "",
    agents: [],
    appPasswords: [],
  }),
  "GET /api/company/second-step": () => ({
    from: null,
    proven: false,
    external: false,
    agents: 0,
    appPasswords: 0,
  }),
  "GET /api/calls": () => ({ enabled: false, calls: [] }),
  // Schreibzeug's own demo (Speicherstadt/schreibzeug, src/demo), static like this one; not connected:
  // files cannot go between mail and documents without both servers.
  "GET /api/documents": () => ({ url: SCHREIBZEUG_DEMO, connected: false }),
  "GET /api/photos": () => ({ photos: [] }),
  // Logos holt nur der echte Server aus dem Internet (server/logos/).
  "POST /api/logos": () => ({ logos: {} }),
  "GET /api/company/sender-logos": () => ({ enabled: false }),
  "GET /api/secure": () => ({ messages: [] }),
  "GET /api/company/idle-logout": () => ({ minutes: 0 }),
  "GET /api/company/phishing-report": () => ({ address: "" }),
  // No assistant without a server and a key (server/assistant/).
  "GET /api/assistant": () => ({ enabled: false }),
  "GET /api/company/assistant": () => ({ assistant: null }),
  "GET /api/company/external-hint": () => ({
    enabled: true,
    partners: [],
    trusted: [],
    domains: [DEV_DOMAIN],
  }),
  "GET /api/company/legal-footer": () => ({ text: "" }),
  "GET /api/company/vacation-templates": () => ({ templates: [] }),
  // Every shared mailbox keeps its sent mails itself, the default (src/lib/sent-copy.ts).
  "GET /api/company/sent-copies": () => ({ copies: {} }),
  // Nirgends ist eine Frist für offene Mails gesetzt, wie zuerst (src/lib/open-deadline.ts).
  "GET /api/company/open-deadlines": () => ({ deadlines: {} }),
  // The demo's search has no index to build (server/company/search-index.ts).
  "GET /api/company/search-index": () => ({ pending: 0, failed: false, known: true }),
  // Stalwart's encryption gateway needs the real server (server/company/encryption-gateway.ts).
  "GET /api/company/encryption-gateway": () => ({ known: false, enabled: false, keys: [] }),
  // Exchange braucht den echten Stalwart (server/company/exchange.ts).
  "GET /api/company/exchange": () => ({ known: false, enabled: false }),
  // Ebenso der Schalter für Kalender-Links (server/company/calendar-links.ts).
  "GET /api/company/calendar-links": () => ({ known: false, enabled: false }),
  // Die Demo ändert keine Firmenverwaltung, also ist ihr Protokoll leer (server/company/audit.ts).
  "GET /api/company/audit": () => ({ entries: [], next: null }),
  "GET /api/company/audit/setup": () => ({ days: 365, parties: [] }),
  "GET /api/company/resources": () => ({ resources: [] }),
  // The demo stands in for a Stalwart without a license (server/company/edition.ts).
  "GET /api/company/edition": () => ({ edition: "community" }),
  // The demo is built from the same package.json as the app it serves (server/app.ts).
  "GET /api/app": () => KONTEXT,
  "GET /api/version": () => ({ version: packageJson.version }),
  // Ohne Firmenverwaltung gibt es keine Vorlagen (server/company/signature-details-routes.ts).
  "GET /api/signature-details/templates": () => NO_COMPANY,
  "GET /api/snippets": () => ({ snippets: [] }),
  "GET /api/pgp/me": () => ({ key: null }),
  "GET /api/pgp/keys": () => ({ keys: [] }),
  "GET /api/smime/me": () => ({ cert: null }),
  "GET /api/smime/certs": () => ({ certs: [] }),
  // Answer pages for attendees outside need the server (server/invitations).
  "POST /api/invitations/links": () => ({ links: {} }),
  "GET /api/image-senders": (store) => ({ senders: store.imageSenders }),
  // Only this browser is signed in to the demo (server/access).
  "GET /api/access/sessions": () => {
    const now = new Date().toISOString();
    return {
      devices: [
        {
          id: "demo",
          ...deviceOf(navigator.userAgent),
          ip: null,
          since: now,
          lastActive: now,
          current: true,
        },
      ],
    };
  },
  // Members of the signed-in person's shared mailboxes, from the seed's groups.
  "GET /api/company/mailbox-members": (store) => ({
    members: Object.fromEntries(
      visibleAccounts(store)
        .slice(1)
        .map((group) => [
          group.id,
          store.accounts.filter((a) => a.groups.includes(group.id)).map((a) => a.id),
        ]),
    ),
  }),
  "GET /api/company/me": (store) => ({
    admin: visibleAccounts(store)[0]?.companyAdmin ?? false,
  }),
};

/** "Immer von …" for pictures from the internet: an address or "@domain" (server/images). */
const imageSenders = async (store: Store, request: Request, add: boolean) => {
  const { address } = (await request.json()) as { address: string };
  const others = store.imageSenders.filter((sender) => sender !== address);
  store.imageSenders = add ? [...others, address] : others;
  return json({ senders: store.imageSenders });
};

export const handleApi = async (store: Store, request: Request, url: URL): Promise<Response> => {
  const route = `${request.method} ${url.pathname}`;
  const fixed = FIXED[route];
  if (fixed) return json(fixed(store));
  if (route === "GET /api/auth/get-session") return json(signedIn(store));
  if (route === "POST /api/auth/sign-in/stalwart") return signIn(store, request);
  if (route === "POST /api/auth/sign-out") {
    store.user = null;
    return json({ success: true });
  }
  if (route === "PUT /api/image-senders") return imageSenders(store, request, true);
  if (route === "POST /api/image-senders/remove") return imageSenders(store, request, false);
  if (route === "GET /api/categories") return json(categoriesOf(store));
  const external = handleExternal(store, request, route);
  if (external) return external;
  const category = route.match(/^PATCH \/api\/categories\/(.+)$/);
  if (category) return saveCategories(store, request, decodeURIComponent(category[1]!));
  console.info(`[demo] ${route}`);
  return json({ error: "Nicht in der Demo" }, 404);
};
