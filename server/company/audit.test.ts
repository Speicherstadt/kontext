// @vitest-environment node
/** Das Protokoll der Firmenverwaltung: genau ein Eintrag je Änderung, keiner bei Ablehnung, nie ein Geheimnis. */
import { readdirSync, readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { encodeWav } from "../model/phone-sounds";
import { createPhoneAdminRoutes } from "../phone/admin-routes";
import { createPhoneSoundRoutes } from "../phone/admin-sounds";
import { makeCert } from "../smime/test-certs";
import { DESCRIPTIONS, NOT_LOGGED } from "./audit";
import { AUDIT_ACTIONS, type NewAuditEntry } from "./audit-actions";
import { companyWithAudit as withAudit } from "./audit-fakes";
import type { CompanyDeps } from "./context";

// Das neue Passwort eines Umzugs prüft sonst der echte Anbieter.
vi.mock("../migration/imap-source", () => ({
  openImap: async () => ({ ok: true, value: { close: async () => {} } }),
}));

afterEach(() => vi.restoreAllMocks());

const nothing = async () => {};

/** Die Telefonie; hier und nicht in audit-fakes.ts, denn sie importiert selbst aus server/company. */
const phoneOf = () => {
  const store = {
    settings: async () => ({
      extraLines: [],
      deskPhones: [],
      line: null,
      sounds: [{ id: "ansage", name: "Begrüßung", seconds: 2 }],
      mailbox: {},
      hours: {},
      menu: {},
      recording: {},
      blocked: { numbers: [] },
    }),
    saveSettings: nothing,
    boxes: async () => [{ id: "box-1", name: "Büro-Box" }],
    startPairing: async (name: string) => ({ box: { id: "box-2", name }, code: "K7QM-4XPA" }),
    removeBox: nothing,
  };
  const service = { reconfigure: nothing, online: () => [] };
  const files = { saveSound: nothing, removeSound: nothing };
  return createPhoneAdminRoutes({
    store: store as never,
    service: service as never,
    sipStatus: async () => ({ ok: true }),
    sounds: createPhoneSoundRoutes({
      store: store as never,
      service: service as never,
      files: files as never,
    }),
  });
};

const companyWithAudit = (email: string | null, deps?: Partial<CompanyDeps>) =>
  withAudit(email, deps, phoneOf());

const CHEF = "chef@firma.de";
/** Steht in jedem Feld, das geheim ist oder Inhalt trägt. */
const SECRET = "GEHEIM-7f3a9c-nie-ins-protokoll";
const PNG = `data:image/png;base64,${Buffer.from("89504e470d0a1a0a0000000d49484452", "hex").toString("base64")}`;
const CERTIFICATE = makeCert({
  organization: "Landesverwaltung Test",
  serial: "01",
  ca: true,
  kind: "p256",
  now: new Date(),
}).pem;
const rule = {
  id: "1",
  name: SECRET,
  enabled: true,
  match: "all",
  conditions: [{ field: "subject", operator: "contains", value: SECRET }],
  moveTo: null,
  markRead: true,
  flag: false,
  forwardTo: `${SECRET}@fremd.test`,
  stop: false,
};
const resource = {
  description: "Werkstatt",
  kind: "room",
  capacity: 4,
  location: SECRET,
  delegateIds: ["2"],
  booking: {
    mode: "manual",
    allowConflicts: false,
    allowRecurring: true,
    allowExternal: false,
    bookingWindowDays: null,
    maxDurationMinutes: null,
  },
};
const vacation = {
  isEnabled: true,
  fromDate: null,
  toDate: null,
  subject: SECRET,
  textBody: SECRET,
  htmlBody: SECRET,
};
const sso = {
  issuerUrl: `https://nutzer:${SECRET}@login.anbieter.test/${SECRET}`,
  clientId: SECRET,
  clientSecret: SECRET,
  scopes: "openid",
  claimUsername: "email",
  usernameDomain: "",
  claimName: "name",
  claimGroups: "",
  audience: "",
  tokenCheck: "jwt",
};

type Case = {
  path: string;
  body?: unknown;
  action: NewAuditEntry["action"];
  /** Adressen der betroffenen Konten. */
  targets?: string[];
  details?: Record<string, unknown>;
};

const ANNA = "anna@firma.de";
const MAX = "max@firma.de";
const INFO = "info@firma.de";

/** Je Route eine gelungene Änderung und was davon im Protokoll steht. */
const CASES: Record<string, Case> = {
  "POST /employees": {
    path: "/employees",
    body: { email: "lena@firma.de", fullName: "Lena Klein", admin: true, mailboxIds: ["g"] },
    action: "people.create",
    targets: ["lena@firma.de", INFO],
    details: { admin: true, mailboxesAdded: ["Büro"] },
  },
  "POST /employees/availability": {
    path: "/employees/availability",
    action: "people.availability",
    details: { count: 3 },
  },
  "PATCH /employees/:id": {
    path: "/employees/2",
    body: {
      fullName: "Anna Klein",
      admin: true,
      active: true,
      aliases: ["buero@firma.de"],
      mailboxIds: [],
    },
    action: "people.change",
    targets: [ANNA, INFO],
    details: {
      name: "Anna Klein",
      admin: true,
      aliasesAdded: ["buero@firma.de"],
      mailboxesRemoved: ["Büro"],
    },
  },
  "POST /employees/:id/password": {
    path: "/employees/2/password",
    action: "access.password",
    targets: [ANNA],
  },
  "DELETE /employees/:id/two-factor": {
    path: "/employees/2/two-factor",
    action: "access.twoFactor",
    targets: [ANNA],
  },
  "PUT /employees/:id/vacation": {
    path: "/employees/2/vacation",
    body: vacation,
    action: "people.vacation",
    targets: [ANNA],
    details: { enabled: true },
  },
  "POST /employees/:id/offboarding": {
    path: "/employees/2/offboarding",
    body: { handoverTo: "3", forwardTo: "1", reply: { subject: SECRET, text: SECRET } },
    action: "people.offboard",
    targets: [ANNA, MAX, CHEF],
    details: { handover: "Max Becker", forward: "Jonas Weber", reply: true },
  },
  "DELETE /employees/:id": { path: "/employees/2", action: "people.delete", targets: [ANNA] },
  "PUT /employees/:id/rules": {
    path: "/employees/2/rules",
    body: { rules: [rule] },
    action: "people.rules",
    targets: [ANNA],
    details: { count: 1 },
  },
  "POST /employees/:id/rules/apply": {
    path: "/employees/2/rules/apply",
    body: { rule },
    action: "people.rulesApplied",
    targets: [ANNA],
    details: { count: 7 },
  },
  "POST /deleted-accounts/:id/restore": {
    path: "/deleted-accounts/t1/restore",
    action: "people.restore",
    targets: ["lena@firma.de"],
  },
  "POST /mailboxes": {
    path: "/mailboxes",
    body: {
      email: "rechnung@firma.de",
      description: "Rechnungen",
      memberIds: ["2"],
      readerIds: ["2", "3"],
    },
    action: "mailboxes.create",
    targets: ["rechnung@firma.de", ANNA, MAX],
    details: { accessFull: ["Anna Weber"], accessRead: ["Max Becker"] },
  },
  "PATCH /mailboxes/:id": {
    path: "/mailboxes/g",
    body: {
      description: "Büro",
      aliases: [],
      memberIds: ["1", "3"],
      readerIds: [],
      sentCopy: "both",
      openDeadline: 2,
    },
    action: "mailboxes.change",
    targets: [INFO, ANNA, MAX, CHEF],
    details: {
      accessFull: ["Max Becker", "Jonas Weber"],
      accessNone: ["Anna Weber"],
      sentCopy: "both",
      openDeadline: 2,
    },
  },
  "PUT /mailboxes/:id/rules": {
    path: "/mailboxes/g/rules",
    body: { rules: [] },
    action: "mailboxes.rules",
    targets: [INFO],
    details: { count: 0 },
  },
  "POST /mailboxes/:id/rules/apply": {
    path: "/mailboxes/g/rules/apply",
    body: { rule },
    action: "mailboxes.rulesApplied",
    targets: [INFO],
    details: { count: 7 },
  },
  "POST /resources": {
    path: "/resources",
    body: { ...resource, local: "werkstatt", domainId: "d" },
    action: "resources.create",
    targets: ["werkstatt@firma.de", ANNA],
    details: { managers: ["Anna Weber"] },
  },
  "PUT /resources/:id": {
    path: "/resources/r",
    body: resource,
    action: "resources.change",
    targets: ["raum@firma.de", ANNA],
    details: { managers: ["Anna Weber"] },
  },
  "DELETE /resources/:id": {
    path: "/resources/r",
    action: "resources.delete",
    targets: ["raum@firma.de"],
  },
  "POST /archive/accounts/:id/restore": {
    path: "/archive/accounts/2/restore",
    body: { ids: ["a2", "b2"] },
    action: "data.itemsRestore",
    targets: [ANNA],
    details: { count: 2 },
  },
  "POST /archive/accounts/:id/destroy": {
    path: "/archive/accounts/2/destroy",
    body: { ids: ["a2"] },
    action: "data.itemsDestroy",
    targets: [ANNA],
    details: { count: 1 },
  },
  "PUT /archive/retention": {
    path: "/archive/retention",
    body: { days: 30 },
    action: "data.itemsRetention",
    details: { days: 30 },
  },
  "PUT /deleted-accounts/retention": {
    path: "/deleted-accounts/retention",
    body: { days: 0 },
    action: "data.accountsRetention",
    details: { days: 0 },
  },
  "PUT /chat-retention": {
    path: "/chat-retention",
    body: { days: 365 },
    action: "data.chatRetention",
    details: { days: 365, removed: 5 },
  },
  "PUT /audit/retention": {
    path: "/audit/retention",
    body: { days: 90 },
    action: "data.auditRetention",
    details: { days: 90 },
  },
  "PUT /backup/settings": {
    path: "/backup/settings",
    body: { enabled: true, time: "03:30" },
    action: "data.backupSettings",
    details: { enabled: true, time: "03:30" },
  },
  "POST /backup/run": { path: "/backup/run", action: "data.backupRun" },
  "POST /migrations": {
    path: "/migrations",
    body: { accountId: "2", fileName: `${SECRET}.pst`, size: 4 },
    action: "migration.file",
    targets: [ANNA],
    details: { source: "Outlook (PST)" },
  },
  "POST /migrations/:id/retry": {
    path: "/migrations/job-1/retry",
    action: "migration.fileRetry",
    targets: [ANNA],
  },
  "POST /syncs": {
    path: "/syncs",
    body: { accountId: "2", provider: "gmx", login: "anna@gmx.test", password: SECRET },
    action: "migration.sync",
    targets: [ANNA],
    details: { provider: "gmx", source: "anna@gmx.test" },
  },
  "POST /syncs/:id/run": {
    path: "/syncs/sync-1/run",
    action: "migration.syncRun",
    targets: [ANNA],
  },
  "PUT /syncs/:id/password": {
    path: "/syncs/sync-1/password",
    body: { password: SECRET },
    action: "migration.syncPassword",
    targets: [ANNA],
  },
  "POST /syncs/:id/finish": {
    path: "/syncs/sync-1/finish",
    action: "migration.syncFinish",
    targets: [ANNA],
  },
  "PUT /syncs/m365": {
    path: "/syncs/m365",
    body: { tenantId: "t", clientId: "c", clientSecret: SECRET },
    action: "migration.m365",
    details: { credentials: true },
  },
  "PUT /encryption-gateway": {
    path: "/encryption-gateway",
    body: { enabled: true },
    action: "security.gateway",
    details: { enabled: true },
  },
  "POST /encryption-gateway/keys": {
    path: "/encryption-gateway/keys",
    body: { email: "kunde@partner.test", key: SECRET },
    action: "security.gatewayKeyAdd",
    details: { address: "kunde@partner.test" },
  },
  "DELETE /encryption-gateway/keys/:id": {
    path: "/encryption-gateway/keys/k1",
    action: "security.gatewayKeyRemove",
    details: { name: "kunde@partner.test" },
  },
  "PUT /exchange": {
    path: "/exchange",
    body: { enabled: false },
    action: "security.exchange",
    details: { enabled: false },
  },
  "PUT /calendar-links": {
    path: "/calendar-links",
    body: { enabled: false },
    action: "security.calendarLinks",
    details: { enabled: false },
  },
  "PUT /phishing-report": {
    path: "/phishing-report",
    body: { address: "it@firma.de" },
    action: "security.phishing",
    details: { stored: true, address: "it@firma.de" },
  },
  "PUT /spam-ai": {
    path: "/spam-ai",
    body: {
      enabled: true,
      provider: "anthropic",
      model: "claude-haiku-5-5",
      apiKey: SECRET,
      url: `https://${SECRET.toLowerCase()}.test/`,
      mode: "shadow",
    },
    action: "security.spamAi",
    details: {
      enabled: true,
      provider: "anthropic",
      model: "claude-haiku-5-5",
      credentials: true,
    },
  },
  "DELETE /spam-ai": { path: "/spam-ai", action: "security.spamAiRemove" },
  "PUT /external-hint": {
    path: "/external-hint",
    body: { enabled: true, partners: ["steuer.test"] },
    action: "security.externalHint",
    details: { enabled: true, domains: ["steuer.test"] },
  },
  "PUT /external-hint/trusted": {
    path: "/external-hint/trusted",
    body: { domains: ["schmitt.test"] },
    action: "security.trustedDomains",
    details: { domains: ["schmitt.test"] },
  },
  "POST /external-hint/trusted": {
    path: "/external-hint/trusted",
    body: { domain: "schmitt.test" },
    action: "security.trustedDomainAdd",
    details: { domains: ["schmitt.test"] },
  },
  "PUT /sender-logos": {
    path: "/sender-logos",
    body: { enabled: false },
    action: "security.senderLogos",
    details: { enabled: false },
  },
  "POST /smime-authorities": {
    path: "/smime-authorities",
    body: { certificate: CERTIFICATE },
    action: "security.smimeAdd",
    details: { name: "Landesverwaltung Test" },
  },
  "DELETE /smime-authorities/:fingerprint": {
    path: "/smime-authorities/AA:BB",
    action: "security.smimeRemove",
    details: { name: "Alte Stelle" },
  },
  "PUT /idle-logout": {
    path: "/idle-logout",
    body: { minutes: 30 },
    action: "security.idleLogout",
    details: { minutes: 30 },
  },
  "PUT /second-step": {
    path: "/second-step",
    body: { from: "2099-01-15T23:00:00.000Z" },
    action: "security.secondStep",
    details: { enabled: true, date: "2099-01-15T23:00:00.000Z" },
  },
  "PUT /sso": {
    path: "/sso",
    body: sso,
    action: "security.sso",
    details: { provider: "login.anbieter.test", credentials: true },
  },
  "DELETE /sso": { path: "/sso", action: "security.ssoRemove" },
  "PUT /sso/domains": {
    path: "/sso/domains",
    body: { domains: [{ id: "d", sso: true, scim: false }] },
    action: "security.ssoDomains",
    details: { ssoDomains: ["firma.de"] },
  },
  "POST /sso/scim-token": { path: "/sso/scim-token", action: "security.scimToken" },
  "DELETE /sso/scim-token": { path: "/sso/scim-token", action: "security.scimTokenRemove" },
  "PUT /signature": {
    path: "/signature",
    body: {
      html: `<p>${SECRET}</p>`,
      text: SECRET,
      apply: true,
      more: [{ id: "c2", name: SECRET, html: SECRET, text: SECRET }],
    },
    action: "settings.signature",
    details: { stored: true, count: 2, applied: true },
  },
  "PUT /legal-footer": {
    path: "/legal-footer",
    body: { text: SECRET },
    action: "settings.legalFooter",
    details: { stored: true },
  },
  "PUT /vacation-templates": {
    path: "/vacation-templates",
    body: { templates: [{ title: SECRET, text: SECRET }] },
    action: "settings.vacationTemplates",
    details: { count: 1 },
  },
  "PUT /assistant": {
    path: "/assistant",
    body: { apiKey: SECRET, model: "claude-haiku-5-5" },
    action: "settings.assistant",
    details: { model: "claude-haiku-5-5", credentials: true },
  },
  "DELETE /assistant": { path: "/assistant", action: "settings.assistantRemove" },
  "PUT /app": {
    path: "/app",
    body: { name: "Kontext Weber", color: "blue" },
    action: "settings.app",
    details: { name: "Kontext Weber", color: "blue" },
  },
  "PUT /branding/logo": {
    path: "/branding/logo",
    body: { logo: PNG },
    action: "settings.logo",
    details: { stored: true },
  },
  "PUT /phone/line": {
    path: "/phone/line",
    body: { registrar: "192.168.178.1", username: SECRET, password: SECRET },
    action: "phone.line",
    details: { credentials: true },
  },
  "PUT /phone/lines": {
    path: "/phone/lines",
    body: { lines: [{ label: "Büro", username: "zwei", password: SECRET, ring: ["2"] }] },
    action: "phone.lines",
    details: { count: 1 },
  },
  "PUT /phone/ring": {
    path: "/phone/ring",
    body: { members: ["2", "3"] },
    action: "phone.ring",
    targets: [ANNA, MAX],
    details: { people: ["Anna Weber", "Max Becker"] },
  },
  "PUT /phone/callbacks": {
    path: "/phone/callbacks",
    body: { board: "g" },
    action: "phone.callbacks",
    targets: [INFO],
    details: { people: ["Büro"] },
  },
  "PUT /phone/desks": {
    path: "/phone/desks",
    body: { desks: [{ label: "Empfang", mac: "00:04:13:aa:bb:cc", extension: "21", member: "2" }] },
    action: "phone.desks",
    details: { count: 1 },
  },
  "PUT /phone/menu": {
    path: "/phone/menu",
    body: { enabled: true, greeting: "ansage", options: [] },
    action: "phone.menu",
    details: { enabled: true },
  },
  "PUT /phone/recording": {
    path: "/phone/recording",
    body: { enabled: true, notice: "ansage" },
    action: "phone.recording",
    details: { enabled: true },
  },
  "PUT /phone/fax": {
    path: "/phone/fax",
    body: { enabled: false, line: "", deliverTo: "g" },
    action: "phone.fax",
    targets: [INFO],
    details: { enabled: false, people: ["Büro"] },
  },
  "PUT /phone/door": {
    path: "/phone/door",
    body: { enabled: true, number: "**11", code: "73519#", members: ["2"] },
    action: "phone.door",
    targets: [ANNA],
    details: { enabled: true, people: ["Anna Weber"] },
  },
  "PUT /phone/blocked": {
    path: "/phone/blocked",
    body: { numbers: ["+49 30 1234567"], anonymous: false },
    action: "phone.blocked",
    details: { count: 1 },
  },
  "PUT /phone/mailbox": {
    path: "/phone/mailbox",
    body: { enabled: true, ringSeconds: 20, greeting: null, deliverTo: "g" },
    action: "phone.mailbox",
    targets: [INFO],
    details: { enabled: true, people: ["Büro"] },
  },
  "PUT /phone/hours": {
    path: "/phone/hours",
    body: { enabled: true, open: [], closedDays: [], greeting: null },
    action: "phone.hours",
    details: { enabled: true },
  },
  "POST /phone/boxes": {
    path: "/phone/boxes",
    body: { name: "Lager-Box" },
    action: "phone.boxAdd",
    details: { name: "Lager-Box" },
  },
  "DELETE /phone/boxes/:id": {
    path: "/phone/boxes/box-1",
    action: "phone.boxRemove",
    details: { name: "Büro-Box" },
  },
  "PUT /phone/sounds": {
    path: "/phone/sounds?name=Urlaub",
    body: encodeWav(new Int16Array(8000)),
    action: "phone.soundAdd",
    details: { name: "Urlaub" },
  },
  "DELETE /phone/sounds/:id": {
    path: "/phone/sounds/ansage",
    action: "phone.soundRemove",
    details: { name: "Begrüßung" },
  },
};

const routes = Object.entries(CASES).map(([route, value]) => ({
  route,
  method: route.split(" ")[0]!,
  ...value,
}));

const valuesOf = (entry: NewAuditEntry) =>
  Object.fromEntries(entry.details.map(({ field, value }) => [field, value]));

describe("Protokoll der Firmenverwaltung", () => {
  it("kennt jede ändernde Route: Eine neue ohne Beschreibung macht diesen Test rot", () => {
    // Jede Abhängigkeit ist da, damit auch die Teile hinter `if (deps.…)` ihre Routen anmelden.
    const all = new Proxy({}, { get: () => all }) as never;
    const { app } = companyWithAudit(CHEF, new Proxy({}, { get: () => all, ownKeys: () => [] }));
    const registered = new Set(
      app.routes
        .filter(({ method }) => !["GET", "ALL"].includes(method))
        .map(({ method, path }) => `${method} ${path.replace("/api/company", "")}`),
    );
    expect([...registered].sort()).toEqual(
      [...Object.keys(DESCRIPTIONS), ...Object.keys(NOT_LOGGED)].sort(),
    );
    // Eine Route für alle Methoden käme oben nicht vor: Unter „ALL“ gibt es nur Prüfungen für alles darunter.
    const forAll = app.routes.filter(({ method }) => method === "ALL").map(({ path }) => path);
    expect(forAll.filter((path) => !path.endsWith("*"))).toEqual([]);
  });

  it("hängt nur an den zwei Stellen, die der Test oben zählt", () => {
    const mounted = readdirSync("server", { recursive: true, encoding: "utf8" })
      .filter((file) => file.endsWith(".ts") && !/(\.test|audit-fakes)\.ts$/.test(file))
      .flatMap((file) =>
        [...readFileSync(`server/${file}`, "utf8").matchAll(/\(\s*"(\/api\/company[^"]*)"/g)].map(
          ([, path]) => path,
        ),
      );
    expect(mounted.sort()).toEqual(["/api/company", "/api/company/phone"]);
  });

  it("nimmt nur aus, was selbst nichts ändert", () => {
    expect(Object.keys(NOT_LOGGED).sort()).toEqual(["POST /sso/test", "PUT /migrations/:id/file"]);
  });

  it("probiert hier jede Route und jede Handlung", () => {
    expect(Object.keys(CASES).sort()).toEqual(Object.keys(DESCRIPTIONS).sort());
    const seen = new Set(routes.map(({ action }) => action));
    // Drei hängen vom Zustand ab und haben unten eigene Tests; das Einrichten der zweiten Stufe und
    // App-Passwörter macht jede Person selbst (server/second-step-duty/notice.ts).
    expect(AUDIT_ACTIONS.filter((action) => !seen.has(action))).toEqual([
      "access.secondStepSetup",
      "access.appPassword",
      "access.lock",
      "access.unlock",
      "mailboxes.restore",
    ]);
  });

  it.each(routes)("$route: genau ein Eintrag", async (one) => {
    const { send, entries } = companyWithAudit(CHEF);
    const response = await send(one.method, one.path, one.body);
    expect(response.ok, await response.clone().text()).toBe(true);
    expect(entries).toHaveLength(1);
    const [entry] = entries;
    expect(entry!.actor).toEqual({ id: "1", name: "Jonas Weber", email: CHEF });
    expect(entry!.action).toBe(one.action);
    expect(entry!.targets.map(({ email }) => email).sort()).toEqual(
      [...(one.targets ?? [])].sort(),
    );
    expect(entry!.targets[0]?.email).toBe(one.targets?.[0]);
    expect(valuesOf(entry!)).toEqual(one.details ?? {});
  });

  it.each(routes)("$route: kein Geheimnis und kein Inhalt im Eintrag", async (one) => {
    const { send, entries } = companyWithAudit(CHEF);
    const response = await send(one.method, one.path, one.body);
    const answer = (await response.text()) || "{}";
    const { password, secret, code } = JSON.parse(answer) as Record<string, string | null>;
    const written = JSON.stringify(entries).toLowerCase();
    for (const hidden of [SECRET, "73519", "BEGIN CERTIFICATE", PNG, password, secret, code]) {
      if (hidden) expect(written).not.toContain(hidden.toLowerCase());
    }
  });

  it.each(routes)("$route: ohne das Recht kein Eintrag", async (one) => {
    for (const email of ["max@firma.de", null]) {
      const { send, entries } = companyWithAudit(email);
      expect((await send(one.method, one.path, one.body)).ok).toBe(false);
      expect(entries).toEqual([]);
    }
  });

  it.each(routes.filter(({ body }) => body !== undefined))(
    "$route: kein Eintrag, wenn die Angaben abgelehnt werden",
    async ({ method, path, route }) => {
      const { send, entries } = companyWithAudit(CHEF);
      const response = await send(method, path, { falsch: true });
      // Ein leerer Patch ist gültig und ändert nichts; alles andere ist eine Ablehnung.
      if (method === "PATCH") {
        expect(entries.map((entry) => valuesOf(entry))).toEqual([{ unchanged: true }]);
        return;
      }
      expect(response.status, route).toBe(400);
      expect(entries).toEqual([]);
    },
  );
});

describe("Protokoll: besondere Fälle", () => {
  it("nennt Sperren und Entsperren beim Namen", async () => {
    const { send, entries } = companyWithAudit(CHEF);
    await send("PATCH", "/employees/2", { active: false });
    expect(entries).toMatchObject([{ action: "access.lock", details: [] }]);
    expect(entries[0]!.targets[0]).toEqual({ id: "2", name: "Anna Weber", email: ANNA });
  });

  it("unterscheidet ein wiederhergestelltes Postfach von einer Person", async () => {
    const { send, entries } = companyWithAudit(CHEF);
    await send("POST", "/deleted-accounts/t2/restore");
    expect(entries).toMatchObject([
      { action: "mailboxes.restore", targets: [{ id: "8", email: "alt@firma.de" }] },
    ]);
  });

  it("liest die Angaben auch, wenn die Anfrage sie nicht als JSON ausweist", async () => {
    const { app, entries } = companyWithAudit(CHEF);
    await app.request("/api/company/exchange", {
      method: "PUT",
      headers: { "content-type": "text/plain" },
      body: JSON.stringify({ enabled: true }),
    });
    expect(entries.map(valuesOf)).toEqual([{ enabled: true }]);
  });

  it("nimmt Unbekanntes aus der Anfrage nicht auf", async () => {
    const { send, entries } = companyWithAudit(CHEF);
    await send("PATCH", "/employees/2", { fullName: "Anna K.", password: SECRET, note: SECRET });
    expect(JSON.stringify(entries)).not.toContain(SECRET);
    expect(entries.map(valuesOf)).toEqual([{ name: "Anna K." }]);
  });

  it("schreibt nichts, wenn es das Gelöschte nicht gab", async () => {
    const { send, entries } = companyWithAudit(CHEF);
    for (const path of ["/smime-authorities/FF", "/phone/boxes/weg", "/phone/sounds/weg"]) {
      expect((await send("DELETE", path)).ok).toBe(true);
    }
    expect(entries).toEqual([]);
  });

  it("schreibt nichts beim Lesen, beim SSO-Test und bei unbekannten Wegen", async () => {
    const { send, entries } = companyWithAudit(CHEF);
    for (const path of ["", "/me", "/archive", "/backup", "/audit", "/audit/setup"]) {
      expect((await send("GET", path)).ok, path).toBe(true);
    }
    await send("POST", "/sso/test");
    expect((await send("POST", "/gibt-es-nicht", {})).status).toBe(404);
    expect(entries).toEqual([]);
  });

  it("lässt die eigenen gelöschten Mails aus, auch die gemeinsamer Postfächer", async () => {
    const own = companyWithAudit(CHEF);
    expect((await own.send("POST", "/archive/accounts/1/restore", { ids: ["a1"] })).ok).toBe(true);
    expect(own.entries).toEqual([]);
    const member = companyWithAudit(ANNA);
    expect((await member.send("POST", "/archive/accounts/g/destroy", { ids: ["ag"] })).ok).toBe(
      true,
    );
    expect(member.entries).toEqual([]);
  });

  it("macht aus einer Datei in Stücken einen Eintrag", async () => {
    const { app, send, entries } = companyWithAudit(CHEF);
    await send("POST", "/migrations", { accountId: "2", fileName: "alt.pst", size: 4 });
    for (const offset of [0, 1, 2, 3]) {
      const response = await app.request(`/api/company/migrations/job-1/file?offset=${offset}`, {
        method: "PUT",
        body: "x",
      });
      expect(response.ok).toBe(true);
    }
    expect(entries.map(({ action }) => action)).toEqual(["migration.file"]);
  });
});

const refuse = async () => ({ ok: false as const, error: "Stalwart: nein" });
const lost = async (): Promise<never> => {
  throw new Error("Verbindung weg");
};
/** Die ausgedachten Teile der Firmenverwaltung, hier mit einem Teil, der scheitert. */
const failing = (deps: Record<string, unknown>) => companyWithAudit(CHEF, deps as never);
const base = {
  listFolders: async () => ({}),
  updateFolders: refuse,
  setSieveScript: refuse,
  endOffboarding: refuse,
};

describe("Protokoll bei Ablehnung und Teilerfolg", () => {
  it("schreibt nichts, wenn Stalwart ablehnt oder nicht antwortet", async () => {
    for (const setEnabled of [refuse, lost]) {
      const { send, entries } = failing({ exchange: { setEnabled } });
      expect((await send("PUT", "/exchange", { enabled: true })).ok).toBe(false);
      expect(entries).toEqual([]);
    }
  });

  it("hält fest, was geschrieben ist, wenn beim Austritt die Übergabe scheitert", async () => {
    const { send, entries } = failing({ mailstore: base });
    const leaving = { handoverTo: "3", forwardTo: null, reply: null };
    expect((await send("POST", "/employees/2/offboarding", leaving)).status).toBe(400);
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      action: "people.offboard",
      targets: [{ id: "2" }, { id: "3" }],
    });
    expect(valuesOf(entries[0]!)).toMatchObject({ partly: true, handover: "Max Becker" });
  });

  it("hält ein neues Passwort fest, auch wenn danach das Abmelden scheitert", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { send, entries } = failing({ endSessions: lost });
    expect((await send("POST", "/employees/2/password")).status).toBe(500);
    expect(entries).toMatchObject([
      { action: "access.password", details: [{ field: "partly", value: true }] },
    ]);
  });

  it("hält ein angelegtes Postfach fest, dessen Zugriffe scheitern", async () => {
    const { send, entries } = failing({ mailstore: base });
    const mailbox = { email: "rechnung@firma.de", description: "Rechnungen", readerIds: ["3"] };
    expect((await send("POST", "/mailboxes", mailbox)).status).toBe(400);
    expect(entries).toMatchObject([
      { action: "mailboxes.create", targets: [{ email: "rechnung@firma.de" }, { id: "3" }] },
    ]);
    expect(valuesOf(entries[0]!).partly).toBe(true);
  });

  it("hält fest, wenn Stalwart nur einen Teil annimmt", async () => {
    const setEnabled = async () => ({ ok: false, error: "Neuladen: nein", partly: true });
    const { send, entries } = failing({ exchange: { setEnabled } });
    expect((await send("PUT", "/exchange", { enabled: true })).status).toBe(400);
    expect(entries.map(valuesOf)).toEqual([{ partly: true, enabled: true }]);
  });
});

describe("Protokoll, das sich nicht schreiben lässt", () => {
  it("lässt Änderung und Antwort stehen und gibt den Eintrag in der Ausgabe des Servers aus", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const audit = {
      add: async () => {
        throw new Error("database or disk is full");
      },
    };
    const { send } = failing({ audit });
    const response = await send("POST", "/employees/2/password");
    expect(response.status).toBe(200);
    // Das Passwort gibt es nur in dieser Antwort: Sie muss ankommen.
    const { password } = (await response.json()) as { password: string };
    expect(password).toMatch(/^\w{4}(-\w{4}){3}$/);
    expect(error).toHaveBeenCalledOnce();
    const line = String(error.mock.calls[0]![0]);
    expect(line).toContain("database or disk is full");
    expect(line).toContain('"action":"access.password"');
    expect(line).toContain(ANNA);
    expect(line).not.toContain(password);
  });
});
