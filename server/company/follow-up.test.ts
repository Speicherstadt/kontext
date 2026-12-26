// @vitest-environment node
/**
 * Was auf jede Änderung in der Firmenverwaltung folgt: Dokumente richtet sich danach, wer in einem
 * gemeinsamen Postfach arbeitet, und die Sitzungen einer Person enden.
 */
import { Hono } from "hono";
import { describe, expect, it, vi } from "vitest";
import { createCompanyMailboxes } from "../documents/company-mailboxes";
import { createMailboxFolders } from "../documents/mailboxes";
import type { DocumentShare, Schreibzeug } from "../documents/schreibzeug";
import { type Roles, type StalwartAccount, toCompany } from "./accounts";
import type { CompanyDeps, Env, Loaded } from "./context";
import { type DeletedAccounts, deletedAccountRoutes } from "./deleted-accounts";
import { employeeRoutes } from "./employees";
import { ANSWER_MS } from "./ending-sessions";
import { mailboxRoutes } from "./mailboxes";
import type { Mailstore } from "./mailstore";
import type { Management } from "./management";
import type { Folder } from "./sharing";

const roles: Roles = { userRoleIds: ["b"], companyRoleId: "f" };
const domains = [{ id: "d", name: "firma.de" }];
const accounts: StalwartAccount[] = [
  { id: "1", "@type": "User", name: "chef", domainId: "d" },
  {
    id: "2",
    "@type": "User",
    name: "anna",
    emailAddress: "anna@firma.de",
    domainId: "d",
    memberGroupIds: { g: true },
    credentials: { "0": { "@type": "Password" } },
  },
  { id: "3", "@type": "User", name: "bert", domainId: "d", memberGroupIds: { g: true } },
  { id: "g", "@type": "Group", name: "info", domainId: "d" },
];
const folders: Record<string, Folder[]> = { g: [{ id: "i", role: "inbox", shareWith: null }] };
const loaded: Loaded = {
  company: toCompany(accounts, roles, domains, folders),
  accounts,
  folders,
  roles,
  selfId: "1",
};

const REFUSED = { ok: false as const, error: "Stalwart: nein" };
const refuse = async () => REFUSED;
const lost = async (): Promise<never> => {
  throw new Error("Verbindung weg");
};
const accept = async () => ({ ok: true as const, value: null });

type Fakes = {
  management?: Partial<Management>;
  mailstore?: Partial<Mailstore>;
  settings?: Partial<CompanyDeps["settings"]>;
  deleted?: Partial<DeletedAccounts>;
  mailboxChanged?: CompanyDeps["mailboxChanged"];
  endSessions?: CompanyDeps["endSessions"];
};

/** Die Routen über einem Stalwart, das überall zustimmt, wo `fakes` nichts anderes sagt. */
const setup = (fakes: Fakes) => {
  const changed: string[] = [];
  const ended: string[] = [];
  const mailboxChanged = fakes.mailboxChanged ?? ((id: string) => void changed.push(id));
  const management = {
    createAccount: async () => ({ ok: true, value: "n" }),
    updateAccounts: accept,
    destroyAccount: accept,
    ...fakes.management,
  } as Management;
  const deps = {
    management,
    mailstore: { listFolders: async () => ({}), updateFolders: accept, ...fakes.mailstore },
    calendars: { welcome: accept },
    settings: {
      publishedSignatures: async () => ({ templates: [], reply: null }),
      ...fakes.settings,
    },
    endSessions: async (email: string) => {
      ended.push(email);
      await fakes.endSessions?.(email);
    },
    edition: async () => "enterprise",
    mailboxChanged,
  } as unknown as CompanyDeps;
  const deleted = {
    read: async () => ({
      retentionMs: null,
      tasks: [
        {
          id: "t",
          "@type": "DestroyAccount",
          accountId: "2",
          accountName: "anna",
          accountDomainId: "d",
          memberGroupIds: { g: true },
        },
        {
          id: "u",
          "@type": "DestroyAccount",
          accountId: "h",
          accountName: "rechnung",
          accountDomainId: "d",
          accountType: "Group",
        },
      ],
    }),
    recover: accept,
    ...fakes.deleted,
  } as unknown as DeletedAccounts;
  const app = new Hono<Env>();
  app.use("*", async (c, next) => {
    c.set("loaded", loaded);
    await next();
  });
  app.onError((error, c) => c.json({ error: error.message }, 500));
  app.route("/mailboxes", mailboxRoutes(deps));
  app.route("/employees", employeeRoutes(deps));
  app.route(
    "/deleted",
    deletedAccountRoutes({
      deleted,
      edition: async () => "enterprise",
      updateAccounts: management.updateAccounts,
      mailboxChanged,
    }),
  );
  const send = async (method: string, path: string, body: unknown = {}) => {
    const response = await app.request(path, {
      method,
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    return { status: response.status, body: await response.json() };
  };
  return { send, changed, ended };
};

const NEW_MAILBOX = { email: "rechnung@firma.de", memberIds: ["2"], readerIds: ["1"] };
const NEW_PERSON = { email: "cora@firma.de", fullName: "Cora", mailboxIds: ["g"] };
const LEAVING = { handoverTo: null, forwardTo: null, reply: null };

const failing = (work: typeof refuse | typeof lost) => ({
  members: { management: { updateAccounts: work } },
  folders: { mailstore: { updateFolders: work } },
  created: { management: { createAccount: work } },
  destroyed: { management: { destroyAccount: work } },
  recovered: { deleted: { recover: work } },
});

type Case = [string, keyof ReturnType<typeof failing>, string, string, unknown, string];
const CASES: Case[] = [
  ["Postfach, Mitglieder", "members", "PATCH", "/mailboxes/g", { memberIds: [] }, "g"],
  ["Postfach, Leser", "folders", "PATCH", "/mailboxes/g", { memberIds: [], readerIds: ["1"] }, "g"],
  ["neues Postfach, Mitglieder", "members", "POST", "/mailboxes", NEW_MAILBOX, "n"],
  ["Person, Postfächer", "members", "PATCH", "/employees/2", { mailboxIds: [] }, "g"],
  ["Person, sperren", "members", "PATCH", "/employees/2", { active: false }, "g"],
  ["Person, Austritt", "members", "POST", "/employees/2/offboarding", LEAVING, "g"],
  ["Person, löschen", "destroyed", "DELETE", "/employees/2", {}, "g"],
  ["neue Person", "created", "POST", "/employees", NEW_PERSON, "g"],
  ["Person, wiederherstellen", "members", "POST", "/deleted/t/restore", {}, "g"],
  ["Postfach, wiederherstellen", "recovered", "POST", "/deleted/u/restore", {}, "h"],
];

describe("Dokumente nach einer Änderung an einem gemeinsamen Postfach", () => {
  it.each(CASES)("%s: folgt, wenn Stalwart ablehnt", async (_, step, method, path, body, id) => {
    const { send, changed } = setup(failing(refuse)[step]);
    expect(await send(method, path, body)).toEqual({
      status: 400,
      body: { error: REFUSED.error },
    });
    expect(changed).toEqual([id]);
  });

  it.each(CASES)("%s: folgt ohne Antwort von Stalwart", async (_, step, method, path, body, id) => {
    const { send, changed } = setup(failing(lost)[step]);
    expect(await send(method, path, body)).toEqual({
      status: 500,
      body: { error: "Verbindung weg" },
    });
    expect(changed).toEqual([id]);
  });

  it.each(CASES)(
    "%s: erfährt, ob Stalwart geantwortet hat",
    async (_, step, method, path, body) => {
      const answers: unknown[] = [];
      const mailboxChanged = (_id: string, answered: boolean) => void answers.push(answered);
      for (const work of [refuse, lost]) {
        await setup({ ...failing(work)[step], mailboxChanged }).send(method, path, body);
      }
      expect(answers).toEqual([true, false]);
    },
  );

  it("folgt einer neuen Person auch, wenn ihre Signatur nicht zu lesen ist", async () => {
    const { send, changed } = setup({ settings: { publishedSignatures: lost } });
    expect((await send("POST", "/employees", NEW_PERSON)).status).toBe(500);
    expect(changed).toEqual(["g"]);
  });

  it("folgt einem wiederhergestellten Postfach", async () => {
    const { send, changed } = setup({});
    expect(await send("POST", "/deleted/u/restore")).toEqual({
      status: 200,
      body: { password: null },
    });
    expect(changed).toEqual(["h"]);
  });

  it("lässt Dokumente in Ruhe, wenn die Änderung niemanden betrifft", async () => {
    const { send, changed } = setup(failing(refuse).members);
    expect((await send("PATCH", "/mailboxes/g", { description: "Büro" })).status).toBe(400);
    expect((await send("PATCH", "/employees/2", { fullName: "Anna W." })).status).toBe(400);
    expect(changed).toEqual([]);
  });

  it("nimmt den Stand aus Stalwart, wenn nur ein Teil der Personen geändert ist", async () => {
    // let: Stalwarts Konten im Test; die Änderung unten schreibt nur eine der beiden Personen.
    let stored = accounts;
    const management = {
      listAccounts: async () => stored,
      listDomains: async () => domains,
      loadRoles: async () => roles,
      updateAccounts: async () => {
        stored = accounts.map((each) => (each.id === "2" ? { ...each, memberGroupIds: {} } : each));
        return REFUSED;
      },
    };
    const mailstore = { listFolders: async () => folders };
    const mailboxes = createCompanyMailboxes({
      management: management as unknown as Management,
      mailstore,
    });
    const shares = new Map<string, DocumentShare>();
    const mailboxFolders = createMailboxFolders({
      schreibzeug: {
        shares: async () => [...shares.values()],
        share: async (_owner: unknown, _id: string, email: string, role: "edit" | "view") => {
          shares.set(email, { userId: email, email, role });
        },
        unshare: async (_owner: unknown, _id: string, userId: string) => {
          shares.delete(userId);
        },
      } as unknown as Schreibzeug,
      load: mailboxes.load,
      forget: mailboxes.forget,
      ids: { get: async () => "f", set: async () => {} },
    });
    await mailboxFolders.changed("g");
    expect([...shares.keys()]).toEqual(["anna@firma.de", "bert@firma.de"]);

    const running: Promise<void>[] = [];
    const { send } = setup({
      management,
      mailboxChanged: (id, answered) => void running.push(mailboxFolders.changed(id, answered)),
    });
    expect((await send("PATCH", "/mailboxes/g", { memberIds: [] })).status).toBe(400);
    await Promise.all(running);
    expect([...shares.keys()]).toEqual(["bert@firma.de"]);
  });
});

/** Jede Änderung, nach der sich eine Person neu anmelden muss. */
const ENDING: [string, "members" | "destroyed", string, string, unknown][] = [
  ["sperren", "members", "PATCH", "/employees/2", { active: false }],
  ["Austritt", "members", "POST", "/employees/2/offboarding", LEAVING],
  ["neues Passwort", "members", "POST", "/employees/2/password", {}],
  ["löschen", "destroyed", "DELETE", "/employees/2", {}],
];

describe("Sitzungen nach einer Änderung an einer Person", () => {
  const ANNA = "anna@firma.de";
  const failEnding = async () => {
    throw new Error("Datenbank voll");
  };

  it.each(ENDING)("%s: enden einmal, wenn Stalwart zustimmt", async (_, _step, ...request) => {
    const { send, ended } = setup({});
    expect((await send(...request)).status).toBe(200);
    expect(ended).toEqual([ANNA]);
  });

  it.each(ENDING)("%s: enden, wenn Stalwart ablehnt", async (_, step, ...request) => {
    const { send, ended } = setup(failing(refuse)[step]);
    expect(await send(...request)).toEqual({ status: 400, body: { error: REFUSED.error } });
    expect(ended).toEqual([ANNA]);
  });

  it.each(ENDING)("%s: enden ohne Antwort von Stalwart", async (_, step, ...request) => {
    const { send, ended } = setup(failing(lost)[step]);
    expect(await send(...request)).toEqual({ status: 500, body: { error: "Verbindung weg" } });
    expect(ended).toEqual([ANNA]);
  });

  it.each(ENDING)("%s: enden schon, solange die Antwort aussteht", async (_, step, ...request) => {
    vi.useFakeTimers();
    try {
      const answer = Promise.withResolvers<{ ok: true; value: null }>();
      const { send, ended } = setup(failing((() => answer.promise) as never)[step]);
      const sent = send(...request);
      await vi.advanceTimersByTimeAsync(ANSWER_MS);
      expect(ended).toEqual([ANNA]);
      // Bis zur Antwort galt noch der alte Stand; wer sich damit angemeldet hat, muss es neu tun.
      answer.resolve({ ok: true, value: null });
      expect((await sent).status).toBe(200);
      expect(ended).toEqual([ANNA, ANNA]);
    } finally {
      vi.useRealTimers();
    }
  });

  it.each(ENDING)("%s: enden nach der Antwort nicht noch einmal", async (_, _step, ...request) => {
    vi.useFakeTimers();
    try {
      const { send, ended } = setup({});
      expect((await send(...request)).status).toBe(200);
      // Wer sich inzwischen neu angemeldet hat, bleibt es.
      await vi.advanceTimersByTimeAsync(2 * ANSWER_MS);
      expect(ended).toEqual([ANNA]);
    } finally {
      vi.useRealTimers();
    }
  });

  it.each([
    ["eine Ablehnung", refuse, 400, REFUSED.error],
    ["eine Ausnahme", lost, 500, "Verbindung weg"],
  ])("meldet %s aus Stalwart, auch wenn das Beenden scheitert", async (_, work, status, error) => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const { send } = setup({ ...failing(work).destroyed, endSessions: failEnding });
      expect(await send("DELETE", "/employees/2")).toEqual({ status, body: { error } });
      expect(warn).toHaveBeenCalledWith(`Sitzungen von ${ANNA}: Datenbank voll`);
    } finally {
      warn.mockRestore();
    }
  });

  it("meldet, wenn nur das Beenden scheitert", async () => {
    const { send } = setup({ endSessions: failEnding });
    expect(await send("DELETE", "/employees/2")).toEqual({
      status: 500,
      body: { error: "Datenbank voll" },
    });
  });

  it.each([
    ["entsperren", { active: true }],
    ["umbenennen", { fullName: "Anna W." }],
  ])("%s: bleiben", async (_, change) => {
    const { send, ended } = setup({ mailstore: { endOffboarding: accept } });
    expect((await send("PATCH", "/employees/2", change)).status).toBe(200);
    expect(ended).toEqual([]);
  });
});
