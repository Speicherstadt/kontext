// @vitest-environment node
/**
 * Das Protokoll, wenn eine Änderung aus mehreren Schritten nach dem ersten abbricht: Was Stalwart schon
 * angenommen hat, steht da, auch wenn die Verbindung danach weg ist.
 */
import { describe, expect, it } from "vitest";
import type { NewAuditEntry } from "./audit-actions";
import { ACCOUNTS, companyWithAudit } from "./audit-fakes";
import { createCalendars } from "./calendars";
import type { CompanyDeps } from "./context";
import { createMailstore } from "./mailstore";
import type { Invocation, StalwartRequest } from "./management";
import { createStalwartSso, SCIM_KEY_DESCRIPTION } from "./sso";

const CHEF = "chef@firma.de";
type Answer = (call: Invocation) => Record<string, unknown>;

/** Ein Stalwart, das je Aufruf antwortet; wirft `answers`, ist die Verbindung weg. */
const stalwart =
  (answers: Answer): StalwartRequest =>
  async (calls) =>
    calls.map((call) => [call[0], answers(call), call[2]]);

const lost = (): never => {
  throw new Error("Verbindung weg");
};

const valuesOf = (entry: NewAuditEntry | undefined) =>
  Object.fromEntries((entry?.details ?? []).map(({ field, value }) => [field, value]));

const withSso = (answers: Answer): Partial<CompanyDeps> => ({
  sso: {
    stalwart: createStalwartSso(stalwart(answers)),
    store: { client: async () => null, save: async () => {} },
    stalwartUrl: "http://stalwart.test",
    publicUrl: "https://kontext.test",
  } as never,
});

describe("Protokoll: Abbruch nach dem ersten Schritt", () => {
  it.each<[string, () => Record<string, unknown>, object]>([
    ["die Verbindung abbricht", lost, { partly: true }],
    [
      "Stalwart ablehnt",
      () => ({ notDestroyed: { "7": { type: "forbidden" } } }),
      { partly: true },
    ],
    ["alles klappt", () => ({ destroyed: ["7"] }), {}],
  ])(
    "nennt ein neues SCIM-Token, wenn beim Löschen des alten %s",
    async (_, onDestroy, details) => {
      const { send, entries } = companyWithAudit(
        CHEF,
        withSso(([method, args]) => {
          if (method === "x:ApiKey/get")
            return { list: [{ id: "7", description: SCIM_KEY_DESCRIPTION }] };
          return args.create ? { created: { k: { id: "8", secret: "API_neu" } } } : onDestroy();
        }),
      );
      // Das neue Token gibt es nur in dieser Antwort: Sie muss ankommen, auch wenn das alte bleibt.
      expect(await (await send("POST", "/sso/scim-token")).json()).toMatchObject({
        secret: "API_neu",
      });
      expect(entries.map(({ action }) => action)).toEqual(["security.scimToken"]);
      expect(valuesOf(entries[0])).toEqual(details);
    },
  );

  it("nennt das Zurücksetzen der zweiten Stufe, auch wenn das Abmelden scheitert", async () => {
    const { send, entries } = companyWithAudit(CHEF, {
      endSessions: async () => {
        throw new Error("database is locked");
      },
    });
    const response = await send("DELETE", "/employees/2/two-factor");
    expect(response.status).toBe(500);
    // Die Person ist noch angemeldet: Das sagt die Antwort, und was zu tun ist.
    expect((await response.json()).error).toMatch(/entfernt.*noch einmal/);
    expect(entries.map(({ action }) => action)).toEqual(["access.twoFactor"]);
    expect(valuesOf(entries[0])).toEqual({ partly: true });
  });

  it("nennt das Ende von SSO für die Domains, auch wenn das Verzeichnis stehen bleibt", async () => {
    const { send, entries } = companyWithAudit(
      CHEF,
      withSso(([method, args]) => {
        if (method === "x:Directory/get") return { list: [{ id: "o", "@type": "Oidc" }] };
        if (method === "x:Domain/get")
          return { list: [{ id: "d", name: "firma.de", directoryId: "o" }] };
        if (method === "x:Domain/set") return { updated: { d: null } };
        return args.destroy ? lost() : { created: { r: { id: "1" } } };
      }),
    );
    expect((await send("DELETE", "/sso")).ok).toBe(false);
    expect(entries.map(({ action }) => action)).toEqual(["security.ssoRemove"]);
    expect(valuesOf(entries[0])).toEqual({ partly: true });
  });

  it("nennt neue Mitglieder eines Postfachs, auch wenn die Ordner nicht mehr antworten", async () => {
    const { send, entries } = companyWithAudit(CHEF, {
      mailstore: { listFolders: async () => ({}), updateFolders: async () => lost() } as never,
    });
    const access = { memberIds: ["2", "3"], readerIds: ["1"] };
    expect((await send("PATCH", "/mailboxes/g", access)).ok).toBe(false);
    expect(entries.map(({ action }) => action)).toEqual(["mailboxes.change"]);
    expect(valuesOf(entries[0])).toMatchObject({ partly: true, accessFull: ["Max Becker"] });
  });

  it("nennt die Verfügbarkeit für alle, wenn nur die ersten Kalender geschrieben sind", async () => {
    // Ein Aufruf je Konto, 16 in einer Anfrage: Bei 20 Personen sind es zwei Anfragen.
    const people = Array.from({ length: 20 }, (_, index) => ({ ...ACCOUNTS[2]!, id: `p${index}` }));
    const calendars = createCalendars(
      stalwart(([method, args]) => {
        if (method === "Calendar/get") return { list: [{ id: "cal", shareWith: null }] };
        return args.accountId === "p19" ? lost() : { updated: { cal: null } };
      }),
    );
    const { send, entries } = companyWithAudit(CHEF, {
      calendars,
      management: {
        listAccounts: async () => [...ACCOUNTS, ...people],
        listDomains: async () => [{ id: "d", name: "firma.de" }],
        loadRoles: async () => ({ userRoleIds: ["b"], companyRoleId: "f" }),
      } as never,
    });
    expect((await send("POST", "/employees/availability")).ok).toBe(false);
    expect(entries.map(({ action }) => action)).toEqual(["people.availability"]);
    expect(valuesOf(entries[0])).toEqual({ partly: true });
  });

  it("nennt eine angewendete Regel, wenn erst nach den ersten 100 Mails Schluss ist", async () => {
    const mails = Array.from({ length: 150 }, (_, index) => `m${index}`);
    const request = stalwart(([method, args]) => {
      if (method === "Mailbox/get") return { list: [{ id: "inbox", role: "inbox" }] };
      if (method === "Email/query") return { ids: mails };
      const ids = (args.ids ?? Object.keys((args.update as object) ?? {})) as string[];
      if (method === "Email/get") {
        if (ids.includes("m149")) lost();
        return { list: ids.map((id) => ({ id, from: null, to: null, cc: null, subject: "x" })) };
      }
      return { updated: Object.fromEntries(ids.map((id) => [id, null])) };
    });
    const real = createMailstore(
      request,
      async () => "blob",
      async () => "",
    );
    const { send, entries } = companyWithAudit(CHEF, {
      mailstore: { listFolders: async () => ({}), applyRules: real.applyRules } as never,
    });
    const rule = {
      id: "1",
      name: "x",
      enabled: true,
      match: "all",
      conditions: [{ field: "subject", operator: "contains", value: "x" }],
      moveTo: null,
      markRead: true,
      flag: false,
      forwardTo: "",
      stop: false,
    };
    expect((await send("POST", "/employees/2/rules/apply", { rule })).ok).toBe(false);
    expect(entries.map(({ action }) => action)).toEqual(["people.rulesApplied"]);
    expect(valuesOf(entries[0])).toEqual({ partly: true });
  });
});

describe("Protokoll: Schritte an Postfach, Verzeichnis und Regeln", () => {
  const refused = async () => ({ ok: false as const, error: "nein" });

  it("nennt neue Leser, wenn Stalwart nur einen Teil der Ordner annahm", async () => {
    const { send, entries } = companyWithAudit(CHEF, {
      mailstore: {
        listFolders: async () => ({}),
        updateFolders: async () => ({ ok: false, error: "nein", partly: true }),
      } as never,
    });
    expect((await send("PATCH", "/mailboxes/g", { readerIds: ["1"] })).status).toBe(400);
    expect(valuesOf(entries[0])).toMatchObject({ partly: true, accessRead: ["Jonas Weber"] });
  });

  it("nennt nichts, wenn Stalwart schon die Mitglieder ablehnt", async () => {
    const { send, entries } = companyWithAudit(CHEF, {
      management: {
        listAccounts: async () => ACCOUNTS,
        listDomains: async () => [{ id: "d", name: "firma.de" }],
        loadRoles: async () => ({ userRoleIds: ["b"], companyRoleId: "f" }),
        updateAccounts: refused,
      } as never,
    });
    const access = { memberIds: ["2", "3"], readerIds: ["1"] };
    expect((await send("PATCH", "/mailboxes/g", access)).status).toBe(400);
    expect(entries).toEqual([]);
  });

  it("nennt kein Ende von SSO, wenn keine Domain daran hing und das Verzeichnis bleibt", async () => {
    const { send, entries } = companyWithAudit(
      CHEF,
      withSso(([method, args]) => {
        if (method === "x:Directory/get") return { list: [{ id: "o", "@type": "Oidc" }] };
        if (method === "x:Domain/get") return { list: [{ id: "d", name: "firma.de" }] };
        return args.destroy
          ? { notDestroyed: { o: { type: "forbidden" } } }
          : { created: { r: { id: "1" } } };
      }),
    );
    expect((await send("DELETE", "/sso")).status).toBe(400);
    expect(entries).toEqual([]);
  });
});

/** Stalwart nahm die Änderung an, lehnte aber einen Teil oder das Neuladen danach ab. */
const half = async () => ({ ok: false as const, error: "Neuladen: nein", partly: true as const });
const archive = {
  get: async () => ({ ok: true, value: [{ id: "a2", accountId: "2", restorable: true }] }),
  restore: half,
  destroy: half,
  setRetention: half,
};
const deletedAccounts = {
  read: async () => ({
    tasks: [
      {
        id: "t",
        "@type": "DestroyAccount",
        accountId: "9",
        accountName: "lena",
        accountDomainId: "d",
        accountType: "User",
      },
    ],
  }),
  recover: half,
  setRetention: half,
};
const room = {
  description: "Raum",
  kind: "room",
  capacity: null,
  location: "",
  delegateIds: [],
  booking: { mode: "manual" },
};
const spamAi = { read: async () => ({}), save: half, remove: half };

type Half = [action: string, deps: object, method: string, path: string, body?: unknown];
const HALVES: Half[] = [
  ["data.itemsRestore", { archive }, "POST", "/archive/accounts/2/restore", { ids: ["a2"] }],
  ["data.itemsDestroy", { archive }, "POST", "/archive/accounts/2/destroy", { ids: ["a2"] }],
  ["data.itemsRetention", { archive }, "PUT", "/archive/retention", { days: 30 }],
  ["settings.logo", { branding: { setLogo: half } }, "PUT", "/branding/logo", { logo: null }],
  ["people.restore", { deletedAccounts }, "POST", "/deleted-accounts/t/restore"],
  [
    "data.accountsRetention",
    { deletedAccounts },
    "PUT",
    "/deleted-accounts/retention",
    { days: 9 },
  ],
  ["resources.change", { resources: { update: half } }, "PUT", "/resources/r", room],
  ["resources.delete", { resources: { remove: half } }, "DELETE", "/resources/r"],
  [
    "security.gateway",
    { encryptionGateway: { setEnabled: half } },
    "PUT",
    "/encryption-gateway",
    { enabled: true },
  ],
  ["security.spamAi", { spamAi }, "PUT", "/spam-ai", { enabled: false }],
  ["security.spamAiRemove", { spamAi }, "DELETE", "/spam-ai"],
];

describe("Protokoll: Stalwart nimmt nur einen Teil an", () => {
  it.each(HALVES)("%s", async (action, deps, method, path, body) => {
    const { send, entries } = companyWithAudit(CHEF, deps as Partial<CompanyDeps>);
    expect((await send(method, path, body)).status).toBe(400);
    expect(entries.map((entry) => entry.action)).toEqual([action]);
    expect(valuesOf(entries[0])).toMatchObject({ partly: true });
  });
});

describe("Protokoll: Name nicht zu lesen", () => {
  it("nennt das Entfernen eines Schlüssels, auch wenn die Liste davor nicht kam", async () => {
    const { send, entries } = companyWithAudit(CHEF, {
      encryptionGateway: {
        read: async () => ({ known: false, enabled: false, keys: [] }),
        removeKey: async () => ({ ok: true, value: null }),
      } as never,
    });
    expect((await send("DELETE", "/encryption-gateway/keys/k1")).ok).toBe(true);
    expect(entries.map(({ action }) => action)).toEqual(["security.gatewayKeyRemove"]);
    expect(valuesOf(entries[0])).toEqual({ name: "k1" });
  });

  it("nimmt Bidi-Steuerzeichen aus Namen: Sie zeichneten den Rest des Eintrags verkehrt", async () => {
    const { send, entries } = companyWithAudit(CHEF);
    await send("PATCH", "/employees/2", { fullName: "\u202Erebew sanoj\u202C" });
    const person = { email: "lena@firma.de", fullName: "Lena \u2067Klein", admin: false };
    await send("POST", "/employees", { ...person, mailboxIds: [] });
    expect(valuesOf(entries[0])).toEqual({ name: "rebew sanoj" });
    expect(entries[1]?.targets[0]?.name).toBe("Lena Klein");
  });
});
