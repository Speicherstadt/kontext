/** Die ganze Firmenverwaltung mit ausgedachtem Stalwart, für die Tests des Protokolls. */
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Hono } from "hono";
import { createPhoneAdminRoutes } from "../phone/admin-routes";
import { createPhoneSoundRoutes } from "../phone/admin-sounds";
import type { Authority } from "../smime/authorities";
import { type Roles, rolesValue, type StalwartAccount } from "./accounts";
import { createMemoryAudit } from "./audit-memory";
import type { CompanyDeps } from "./context";
import { createCompanyRoutes } from "./routes";

const roles: Roles = { userRoleIds: ["b"], companyRoleId: "f" };

const person = (id: string, name: string, fullName: string, admin = false): StalwartAccount => ({
  id,
  "@type": "User",
  name,
  domainId: "d",
  description: fullName,
  emailAddress: `${name}@firma.de`,
  roles: rolesValue(admin, roles),
  permissions: { "@type": "Inherit" },
  credentials: { "0": { "@type": "Password" } },
});

/** Chef (mit dem Recht), Anna in info@, Max nur lesend in info@, dazu ein Besprechungsraum. */
export const ACCOUNTS: StalwartAccount[] = [
  person("1", "chef", "Jonas Weber", true),
  { ...person("2", "anna", "Anna Weber"), memberGroupIds: { g: true } },
  person("3", "max", "Max Becker"),
  {
    id: "g",
    "@type": "Group",
    name: "info",
    domainId: "d",
    description: "Büro",
    emailAddress: "info@firma.de",
    roles: { "@type": "Default" },
  },
  {
    id: "r",
    "@type": "Resource" as never,
    name: "raum",
    domainId: "d",
    description: "Besprechung",
    emailAddress: "raum@firma.de",
  },
];

const done = async () => ({ ok: true as const, value: null });
const nothing = async () => {};

/** Stalwarts Rechte „nur lesen“ an einem Ordner (sharing.ts). */
const READER = { mayReadItems: true };

const OLD_AUTHORITY = {
  fingerprint: "AA:BB",
  subject: "Alte Stelle",
} as Authority;

const migrationsOf = () => {
  const job = {
    id: "job-1",
    accountId: "2",
    accountEmail: "anna@firma.de",
    status: "failed",
    received: 0,
    size: 4,
  };
  return {
    workDir: mkdtempSync(join(tmpdir(), "kontext-audit-")),
    jobs: {
      list: async () => [job],
      get: async () => job,
      create: async (input: object) =>
        Object.assign(job, input, { status: "uploading", received: 0 }),
      update: async (_: string, change: object) => void Object.assign(job, change),
    },
    runner: { enqueue: nothing },
  } as unknown as CompanyDeps["migrations"];
};

const syncsOf = () =>
  ({
    syncs: {
      list: async () => [],
      get: async () => ({
        id: "sync-1",
        accountId: "2",
        accountEmail: "anna@firma.de",
        login: "anna@gmx.test",
        host: "imap.gmx.net",
        port: 993,
        status: "active",
      }),
      create: async (input: object) => ({ ...input, id: "sync-1" }),
      update: nothing,
    },
    runner: { enqueue: nothing, settled: nothing },
    sealer: { seal: async () => "versiegelt", open: async () => "" },
    microsoft: {
      load: async () => ({ tenantId: "t", clientId: "c", clientSecret: "s" }),
      save: nothing,
      graph: () => ({ authorize: done, get: async () => ({}), all: async () => ({ items: [] }) }),
    },
  }) as unknown as CompanyDeps["syncs"];

const settingsOf = () =>
  ({
    signature: async () => null,
    saveSignature: nothing,
    saveLegalFooter: nothing,
    saveIdleLogout: nothing,
    saveVacationTemplates: nothing,
    savePhishingReport: nothing,
    sentCopies: async () => ({}),
    saveSentCopy: nothing,
    assistant: async () => null,
    saveAssistant: nothing,
  }) as unknown as CompanyDeps["settings"];

const mailstoreOf = () =>
  ({
    listFolders: async (ids: string[]) =>
      Object.fromEntries(
        ids.map((id) => [
          id,
          [{ id: "inbox", role: "inbox", shareWith: id === "g" ? { "3": READER } : null }],
        ]),
      ),
    updateFolders: done,
    setVacation: done,
    listIdentities: async () => [],
    updateIdentities: done,
    setSieveScript: done,
    setRules: done,
    applyRules: async () => 7,
    endOffboarding: done,
  }) as unknown as CompanyDeps["mailstore"];

const enterpriseOf = () =>
  ({
    archive: {
      get: async (ids: string[]) => ({
        ok: true,
        value: ids.map((id) => ({ id, accountId: id.slice(1), restorable: true })),
      }),
      list: async () => ({ ok: true, value: [] }),
      restore: done,
      destroy: done,
      retention: async () => ({ known: true, ms: null }),
      setRetention: done,
    },
    deletedAccounts: {
      read: async () => ({
        retentionMs: null,
        tasks: [
          {
            id: "t1",
            "@type": "DestroyAccount",
            accountId: "9",
            accountName: "lena",
            accountDomainId: "d",
            accountType: "User",
          },
          {
            id: "t2",
            "@type": "DestroyAccount",
            accountId: "8",
            accountName: "alt",
            accountDomainId: "d",
            accountType: "Group",
          },
        ],
      }),
      recover: done,
      setRetention: done,
    },
    branding: { read: async () => ({ known: true, logo: null }), setLogo: done },
    spamAi: { read: async () => ({}), save: done, remove: done },
    sso: {
      stalwart: {
        read: async () => ({
          directoryId: "o",
          directory: null,
          domains: [{ id: "d", name: "firma.de", sso: false, scim: false, otherDirectory: false }],
        }),
        saveDirectory: done,
        removeDirectory: done,
        setDomains: done,
        scimKey: async () => null,
        newScimKey: async () => ({ ok: true, value: { secret: "SCIM-GEHEIM", canDelete: true } }),
        removeScimKey: done,
      },
      store: { client: async () => null, save: nothing },
      stalwartUrl: "http://stalwart.test",
      publicUrl: "https://kontext.test",
      fetch: async () => new Response("{}", { status: 404 }),
    },
  }) as unknown as Partial<CompanyDeps>;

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

/** Die App wie in wiring/, mit der Telefonie daneben; `email` ist angemeldet. */
export const companyWithAudit = (email: string | null, deps: Partial<CompanyDeps> = {}) => {
  const { log, entries } = createMemoryAudit();
  const company = createCompanyRoutes({
    audit: log,
    management: {
      listAccounts: async () => ACCOUNTS,
      listDomains: async () => [{ id: "d", name: "firma.de" }],
      loadRoles: async () => roles,
      createAccount: async () => ({ ok: true, value: "neu" }),
      updateAccounts: done,
      destroyAccount: done,
      indexQueue: async () => [],
    },
    mailstore: mailstoreOf(),
    calendars: {
      welcome: async () => ({ ok: true, value: 1 }),
      showEveryone: async () => ({ ok: true, value: 3 }),
    },
    settings: settingsOf(),
    externalHint: {
      read: async () => ({ enabled: true, partners: [], trusted: [] }),
      save: nothing,
      saveTrusted: nothing,
      trust: nothing,
    },
    smimeAuthorities: {
      list: async () => [OLD_AUTHORITY],
      add: async () => ({ ...OLD_AUTHORITY, fingerprint: "CC", subject: "Landesverwaltung Test" }),
      remove: nothing,
    } as never,
    signatureDetails: { of: async () => ({}), save: nothing } as never,
    categories: { list: async () => ({}), update: async () => null },
    migrations: migrationsOf(),
    syncs: syncsOf(),
    currentEmail: async () => email,
    endSessions: nothing,
    chatRetention: { days: async () => 0, setDays: nothing },
    pruneChat: async () => 5,
    encryptionGateway: {
      read: async () => ({
        known: true,
        enabled: false,
        keys: [{ id: "k1", email: "kunde@partner.test" }],
      }),
      setEnabled: done,
      addKey: done,
      removeKey: done,
    } as never,
    exchange: { read: async () => ({ known: true, enabled: true }), setEnabled: done },
    resources: {
      list: async () => [],
      create: async () => ({ ok: true, value: { id: "r2" } }),
      update: done,
      remove: done,
    },
    backup: {
      read: async () => ({ status: null }),
      saveSettings: nothing,
      requestRun: nothing,
    } as never,
    edition: async () => "enterprise",
    ...enterpriseOf(),
    ...deps,
  });
  const app = new Hono();
  app.route("/api/company", company);
  app.route("/api/company/phone", phoneOf());
  const send = (method: string, path: string, body?: unknown) =>
    app.request(`/api/company${path}`, {
      method,
      ...(body === undefined
        ? {}
        : { body: body instanceof Uint8Array ? body.slice() : JSON.stringify(body) }),
    });
  return { app, send, entries, log };
};
