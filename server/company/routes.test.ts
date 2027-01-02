import { describe, expect, it } from "vitest";
import { KONTEXT } from "../../src/lib/app-identity";
import { type OpenDeadlines, withDeadline } from "../../src/lib/open-deadline";
import { type SentCopy, withSentCopy } from "../../src/lib/sent-copy";
import { EMPTY_BOOK } from "../../src/lib/signature-book";
import { type Roles, rolesValue, type StalwartAccount } from "./accounts";
import { createMemoryAudit } from "./audit-memory";
import type { Mailstore } from "./mailstore";
import type { Management } from "./management";
import { createCompanyRoutes } from "./routes";
import { createSignatureTemplateStore } from "./signature-store";

const roles: Roles = { userRoleIds: ["b"], companyRoleId: "f" };

const account = (id: string, name: string, admin = false): StalwartAccount => ({
  id,
  "@type": "User",
  name,
  domainId: "d",
  description: name,
  emailAddress: `${name}@firma.de`,
  roles: rolesValue(admin, roles),
  permissions: { "@type": "Inherit" },
  credentials: { "0": { "@type": "Password" } },
});

/** A Stalwart that keeps the calls; enough for the rules the routes decide. */
const fakeManagement = ({
  annaInInfo = false,
  credentials = { "0": { "@type": "Password" } },
  credentialsLater = credentials,
}: {
  annaInInfo?: boolean;
  credentials?: StalwartAccount["credentials"];
  credentialsLater?: StalwartAccount["credentials"];
} = {}) => {
  // Was Stalwart nennt: beim Laden der Anfrage `credentials`, danach `credentialsLater`.
  const seen = [credentials];
  const updates: Record<string, Record<string, unknown>>[] = [];
  const created: Record<string, unknown>[] = [];
  const destroyed: string[] = [];
  const management: Management = {
    listAccounts: async () => [
      account("1", "chef", true),
      {
        ...account("2", "anna"),
        credentials: seen.shift() ?? credentialsLater,
        ...(annaInInfo ? { memberGroupIds: { g: true as const } } : {}),
      },
      { id: "g", "@type": "Group", name: "info", domainId: "d", roles: { "@type": "Default" } },
    ],
    listDomains: async () => [{ id: "d", name: "firma.de" }],
    loadRoles: async () => roles,
    createAccount: async (value) => {
      created.push(value);
      return { ok: true, value: "3" };
    },
    updateAccounts: async (patches) => {
      updates.push(patches);
      return { ok: true, value: null };
    },
    destroyAccount: async (id) => {
      destroyed.push(id);
      return { ok: true, value: null };
    },
    externalDirectory: async () => false,
    directoryDomains: async () => new Set<string>(),
    indexQueue: async () => [
      { index: "email", queuedUpdates: 40, queuedDeletions: 2, status: { "@type": "Running" } },
    ],
  };
  const shared: Record<string, Record<string, unknown>>[] = [];
  const rules: { accountId: string; rules: unknown[] }[] = [];
  const back: string[] = [];
  const mailstore: Mailstore = {
    listFolders: async (accountIds) =>
      Object.fromEntries(
        accountIds.map((id) => [id, [{ id: "inbox", role: "inbox", shareWith: null }]]),
      ),
    updateFolders: async (_accountId, update) => {
      shared.push(update);
      return { ok: true, value: null };
    },
    getVacation: async () => ({
      isEnabled: false,
      fromDate: null,
      toDate: null,
      subject: null,
      textBody: null,
      htmlBody: null,
      departed: false,
    }),
    setVacation: async () => ({ ok: true, value: null }),
    listIdentities: async () => [],
    signatureBook: async () => EMPTY_BOOK,
    changeSignatureBook: async (_accountId, change) => change(EMPTY_BOOK),
    setSieveScript: async () => ({ ok: true, value: null }),
    updateIdentities: async () => ({ ok: true, value: null }),
    getRules: async () => ({ rules: [], folders: [] }),
    setRules: async (accountId, list) => {
      rules.push({ accountId, rules: list });
      return { ok: true, value: null };
    },
    applyRules: async () => 2,
    endOffboarding: async (accountId) => {
      back.push(accountId);
      return { ok: true, value: null };
    },
  };
  return { management, mailstore, updates, created, destroyed, shared, rules, back };
};

const LICENSE = { used: 12, limit: 25, validTo: "2027-12-31T00:00:00.000Z", domain: "firma.de" };

const setup = (
  email: string | null,
  options: {
    welcomeError?: string;
    annaInInfo?: boolean;
    community?: boolean;
    credentials?: StalwartAccount["credentials"];
    credentialsLater?: StalwartAccount["credentials"];
  } = {},
) => {
  const { welcomeError } = options;
  const fake = fakeManagement(options);
  const footer = { text: "" };
  const idle = { minutes: 0 };
  const vacation = { templates: [] as { title: string; text: string }[] };
  const phishing = { address: "" };
  const sentCopies: { copies: Record<string, SentCopy> } = { copies: {} };
  const openDeadlines: { saved: OpenDeadlines } = { saved: {} };
  const assistant = { setting: null as { apiKey: string; model: string } | null };
  const ended: string[] = [];
  const welcomed: { newcomer: string; people: string[] }[] = [];
  const shownToAll: string[][] = [];
  const changedMailboxes: string[] = [];
  let externalHint = { enabled: false, partners: [] as string[] };
  let trusted: string[] = [];
  let logos = true;
  const app = createCompanyRoutes({
    audit: createMemoryAudit().log,
    categories: {
      list: async (ids) => Object.fromEntries(ids.map((id) => [id, []])),
      update: async () => null,
    },
    management: fake.management,
    mailstore: fake.mailstore,
    calendars: {
      welcome: async (newcomer, people) => {
        welcomed.push({ newcomer, people });
        return welcomeError ? { ok: false, error: welcomeError } : { ok: true, value: 1 };
      },
      showEveryone: async (people) => {
        shownToAll.push(people);
        return { ok: true, value: people.length };
      },
    },
    settings: {
      ...signatureStore(),
      m365: async () => null,
      saveM365: async () => {},
      legalFooter: async () => footer.text,
      saveLegalFooter: async (text) => {
        footer.text = text;
      },
      idleLogout: async () => idle.minutes,
      saveIdleLogout: async (minutes) => {
        idle.minutes = minutes;
      },
      vacationTemplates: async () => vacation.templates,
      saveVacationTemplates: async (templates) => {
        vacation.templates = templates;
      },
      phishingReport: async () => phishing.address,
      savePhishingReport: async (address) => {
        phishing.address = address;
      },
      sentCopies: async () => sentCopies.copies,
      saveSentCopy: async (accountId, copy) => {
        sentCopies.copies = withSentCopy(sentCopies.copies, accountId, copy);
      },
      openDeadlines: async () => openDeadlines.saved,
      saveOpenDeadline: async (accountId, days) => {
        openDeadlines.saved = withDeadline(openDeadlines.saved, accountId, days);
      },
      assistant: async () => assistant.setting,
      saveAssistant: async (setting) => {
        assistant.setting = setting;
      },
    },
    externalHint: {
      read: async () => ({ ...externalHint, trusted }),
      save: async (settings) => {
        externalHint = settings;
      },
      saveTrusted: async (domains) => {
        trusted = domains;
      },
      trust: async (domain) => {
        trusted = [...new Set([...trusted, domain])].sort();
      },
    },
    appIdentity: { read: async () => KONTEXT, save: async () => {} },
    senderLogos: {
      enabled: async () => logos,
      setEnabled: async (enabled) => {
        logos = enabled;
      },
    },
    signatureDetails: {
      of: async () => ({ phone: "", mobile: "", position: "", department: "" }),
      save: async () => {},
    },
    migrations: {} as never,
    syncs: {} as never,
    currentEmail: async () => email,
    endSessions: async (address) => {
      ended.push(address);
    },
    random: (size) => new Uint8Array(size),
    smimeAuthorities: {
      list: async () => [],
      add: async () => {
        throw new Error("not in this test");
      },
      remove: async () => {},
    } as never,
    mailboxChanged: (id) => {
      changedMailboxes.push(id);
    },
    backup: {
      read: async () => ({
        settings: { enabled: true, time: "03:00" },
        status: null,
        requested: false,
        host: "missing",
        log: "",
      }),
      saveSettings: async () => {},
      requestRun: async () => {},
    },
    edition: async () => (options.community ? "community" : "enterprise"),
    license: async () => LICENSE,
  });
  const send = (method: string, path: string, body?: unknown) =>
    app.request(path, {
      method,
      headers: { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  const hint = () => externalHint;
  const trustedDomains = () => trusted;
  return {
    ...fake,
    ended,
    welcomed,
    shownToAll,
    changedMailboxes,
    trustedDomains,
    footer,
    idle,
    vacation,
    phishing,
    sentCopies,
    openDeadlines,
    assistant,
    send,
    hint,
  };
};

type Setup = ReturnType<typeof setup>;

/** Die Vorlagen der Firmen-Signatur im Speicher statt in SQLite. */
const signatureStore = () => {
  const kept = new Map<string, string>();
  return createSignatureTemplateStore(
    async (key) => kept.get(key) ?? null,
    async (key, value) => void kept.set(key, value),
  );
};

describe("Firmenverwaltung", () => {
  it("is only for users with the company role", async () => {
    expect(await (await setup("anna@firma.de").send("GET", "/me")).json()).toEqual({
      admin: false,
    });
    expect((await setup(null).send("GET", "/me")).status).toBe(401);
    expect((await setup("anna@firma.de").send("GET", "/")).status).toBe(403);
    expect((await setup(null).send("GET", "/")).status).toBe(403);
    expect((await setup("anna@firma.de").send("POST", "/backup/run")).status).toBe(403);
    const off = { enabled: false };
    expect((await setup("anna@firma.de").send("PUT", "/calendar-links", off)).status).toBe(403);
    expect((await setup("chef@firma.de").send("GET", "/backup")).status).toBe(200);
    expect((await setup("anna@firma.de").send("GET", "/smime-authorities")).status).toBe(403);
    expect(await (await setup("chef@firma.de").send("GET", "/smime-authorities")).json()).toEqual({
      authorities: [],
    });
    expect(await (await setup("chef@firma.de").send("GET", "/me")).json()).toEqual({
      admin: true,
    });
  });

  it("tells the company admin how much the search index still has to take in", async () => {
    expect((await setup("anna@firma.de").send("GET", "/search-index")).status).toBe(403);
    expect(await (await setup("chef@firma.de").send("GET", "/search-index")).json()).toEqual({
      pending: 42,
      failed: false,
      known: true,
    });
  });

  it("creates a person with a new password", async () => {
    const { send, created } = setup("chef@firma.de");
    const response = await send("POST", "/employees", {
      email: "lena@firma.de",
      fullName: "Lena Klein",
    });
    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({ id: "3", password: "aaaa-aaaa-aaaa-aaaa" });
    expect(created[0]).toMatchObject({ "@type": "User", name: "lena", domainId: "d" });
  });

  it("shows a new person's calendar to the colleagues and theirs to them", async () => {
    const { send, welcomed } = setup("chef@firma.de");
    await send("POST", "/employees", { email: "lena@firma.de", fullName: "Lena Klein" });
    expect(welcomed).toHaveLength(1);
    expect(welcomed[0]!.newcomer).toBe("3");
    expect(welcomed[0]!.people).toContain("3");
    expect(welcomed[0]!.people.length).toBeGreaterThan(1);
  });

  it("still hands out the new password when sharing the calendars fails", async () => {
    const { send, created } = setup("chef@firma.de", {
      welcomeError: "Kalender: Stalwart-Verwaltung: 503",
    });
    const response = await send("POST", "/employees", {
      email: "lena@firma.de",
      fullName: "Lena Klein",
    });
    expect(response.status).toBe(201);
    expect(await response.json()).toMatchObject({ id: "3", password: "aaaa-aaaa-aaaa-aaaa" });
    expect(created).toHaveLength(1);
  });

  it("switches free and busy times on for all", async () => {
    const { send, shownToAll } = setup("chef@firma.de");
    const response = await send("POST", "/employees/availability");
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ calendars: shownToAll[0]!.length });
  });

  it("deactivates a person and ends their sessions", async () => {
    const { send, updates, ended } = setup("chef@firma.de");
    expect((await send("PATCH", "/employees/2", { active: false })).status).toBe(200);
    expect(updates[0]).toEqual({
      "2": {
        permissions: {
          "@type": "Merge",
          enabledPermissions: {},
          disabledPermissions: { authenticate: true },
        },
      },
    });
    expect(ended).toEqual(["anna@firma.de"]);
  });

  it("lets the shared mailboxes' folders in Dokumente follow a person's membership", async () => {
    const joining = setup("chef@firma.de");
    expect((await joining.send("PATCH", "/employees/2", { mailboxIds: ["g"] })).status).toBe(200);
    expect(joining.updates).toEqual([{ "2": { "memberGroupIds/g": true } }]);
    expect(joining.changedMailboxes).toEqual(["g"]);
    // The dialog sends the mailboxes with every save; unchanged ones are left alone.
    await joining.send("PATCH", "/employees/2", { fullName: "Anna W.", mailboxIds: [] });
    expect(joining.changedMailboxes).toEqual(["g"]);

    const created = setup("chef@firma.de");
    const made = await created.send("POST", "/employees", {
      fullName: "Bert",
      email: "bert@firma.de",
      mailboxIds: ["g"],
    });
    expect(made.status).toBe(201);
    expect(created.changedMailboxes).toEqual(["g"]);

    for (const leave of [
      (send: Setup["send"]) => send("PATCH", "/employees/2", { active: false }),
      (send: Setup["send"]) => send("PATCH", "/employees/2", { mailboxIds: [] }),
      (send: Setup["send"]) =>
        send("POST", "/employees/2/offboarding", {
          handoverTo: null,
          forwardTo: null,
          reply: null,
        }),
    ]) {
      const member = setup("chef@firma.de", { annaInInfo: true });
      expect((await leave(member.send)).status).toBe(200);
      expect(member.changedMailboxes).toEqual(["g"]);
    }
  });

  it("deletes a person, never the own account", async () => {
    const { send, destroyed, ended } = setup("chef@firma.de", { annaInInfo: true });
    expect((await send("DELETE", "/employees/1")).status).toBe(400);
    expect((await send("DELETE", "/employees/g")).status).toBe(404);
    expect((await send("DELETE", "/employees/2")).status).toBe(200);
    expect(destroyed).toEqual(["2"]);
    expect(ended).toEqual(["anna@firma.de"]);
  });

  it("deletes nobody in Community, where leaving is the way out", async () => {
    const { send, destroyed } = setup("chef@firma.de", { community: true });
    expect((await send("DELETE", "/employees/2")).status).toBe(403);
    expect(destroyed).toEqual([]);
  });

  it("ends the offboarding when a person is unlocked again", async () => {
    const { send, back } = setup("chef@firma.de");
    expect((await send("PATCH", "/employees/2", { active: true })).status).toBe(200);
    expect(back).toEqual(["2"]);
  });

  it("keeps the rules of shared mailboxes, not of other accounts", async () => {
    const { send, rules } = setup("chef@firma.de");
    const rule = {
      id: "r",
      name: "",
      enabled: true,
      match: "all",
      conditions: [{ field: "subject", operator: "contains", value: "Rechnung" }],
      moveTo: null,
      markRead: true,
      flag: false,
      forwardTo: null,
      categories: [],
      stop: false,
    };
    expect((await send("PUT", "/mailboxes/g/rules", { rules: [rule] })).status).toBe(200);
    // A rule from before "Aufgabe anlegen" gets it switched off.
    expect(rules).toEqual([{ accountId: "g", rules: [{ ...rule, createTask: false }] }]);
    expect((await send("PUT", "/mailboxes/2/rules", { rules: [rule] })).status).toBe(404);
    expect((await send("PUT", "/mailboxes/g/rules", { rules: [{ id: 1 }] })).status).toBe(400);
    expect(await (await send("POST", "/mailboxes/g/rules/apply", { rule })).json()).toEqual({
      changed: 2,
    });
  });

  it("keeps an employee's own rules, not those of unknown accounts", async () => {
    const { send, rules } = setup("chef@firma.de");
    const rule = {
      id: "r",
      name: "",
      enabled: true,
      match: "all",
      conditions: [{ field: "from", operator: "contains", value: "lieferant.de" }],
      moveTo: null,
      markRead: false,
      flag: true,
      forwardTo: null,
      categories: [],
      stop: false,
      createTask: false,
    };
    expect(await (await send("GET", "/employees/2/rules")).json()).toEqual({
      rules: [],
      folders: [],
      categories: [],
    });
    expect((await send("PUT", "/employees/2/rules", { rules: [rule] })).status).toBe(200);
    expect(rules).toEqual([{ accountId: "2", rules: [rule] }]);
    // A shared mailbox is not an employee, nor is an account outside the company.
    expect((await send("PUT", "/employees/g/rules", { rules: [rule] })).status).toBe(404);
    expect((await send("GET", "/employees/9/rules")).status).toBe(404);
    expect(await (await send("POST", "/employees/2/rules/apply", { rule })).json()).toEqual({
      changed: 2,
    });
  });

  it("keeps employees' rules to the admin", async () => {
    const { send, rules } = setup("anna@firma.de");
    expect((await send("GET", "/employees/1/rules")).status).toBe(403);
    expect((await send("PUT", "/employees/1/rules", { rules: [] })).status).toBe(403);
    expect(rules).toEqual([]);
  });

  it("writes only what a person's change names", async () => {
    const { send, updates } = setup("chef@firma.de", { annaInInfo: true });
    const change = { fullName: "Anna Weber", admin: true, aliases: ["a.weber@firma.de"] };
    expect((await send("PATCH", "/employees/2", { ...change, mailboxIds: [] })).status).toBe(200);
    expect(updates).toEqual([
      {
        "2": {
          description: "Anna Weber",
          roles: { "@type": "Custom", roleIds: { b: true, f: true } },
          aliases: { "0": { name: "a.weber", domainId: "d", enable: true } },
          "memberGroupIds/g": null,
        },
      },
    ]);
    // Bleibt alles, wie es ist, nennt die Änderung nichts.
    await send("PATCH", "/employees/2", { mailboxIds: ["g"] });
    expect(updates.at(-1)).toStrictEqual({ "2": {} });
  });

  it("takes the Firmenverwaltung away from a person", async () => {
    const { send, updates } = setup("chef@firma.de");
    expect((await send("PATCH", "/employees/2", { admin: false })).status).toBe(200);
    expect(updates).toStrictEqual([{ "2": { roles: { "@type": "User" } } }]);
  });

  it("refuses a person's change as a whole, the address before the mailbox", async () => {
    const { send, updates } = setup("chef@firma.de");
    const wrong = { fullName: "Anna", aliases: ["a@andere.de"], mailboxIds: ["fremd"] };
    const address = await send("PATCH", "/employees/2", wrong);
    expect(address.status).toBe(400);
    expect(await address.json()).toEqual({
      error: "Die Domain andere.de gehört nicht zu diesem Server.",
    });
    const mailbox = await send("PATCH", "/employees/2", { ...wrong, aliases: [] });
    expect(await mailbox.json()).toEqual({ error: "Unbekanntes Postfach." });
    expect(updates).toEqual([]);
  });

  it("writes a mailbox's description and addresses, an empty description as none", async () => {
    const { send, updates } = setup("chef@firma.de");
    await send("PATCH", "/mailboxes/g", { description: "", aliases: ["post@firma.de"] });
    await send("PATCH", "/mailboxes/g", { aliases: [] });
    await send("PATCH", "/mailboxes/g", { sentCopy: "both" });
    expect(updates).toStrictEqual([
      {
        g: {
          description: null,
          aliases: { "0": { name: "post", domainId: "d", enable: true } },
        },
      },
      { g: { aliases: {} } },
    ]);
    const refused = await send("PATCH", "/mailboxes/g", {
      description: "Neu",
      aliases: ["a@andere.de"],
    });
    expect(refused.status).toBe(400);
    expect(updates).toHaveLength(2);
  });

  it("does not let the admin lock themselves out", async () => {
    const { send, updates } = setup("chef@firma.de");
    expect((await send("PATCH", "/employees/1", { admin: false })).status).toBe(400);
    expect((await send("PATCH", "/employees/1", { active: false })).status).toBe(400);
    expect(updates).toEqual([]);
  });

  it("resets a password", async () => {
    const { send, updates } = setup("chef@firma.de");
    expect(await (await send("POST", "/employees/2/password")).json()).toEqual({
      password: "aaaa-aaaa-aaaa-aaaa",
    });
    expect(updates).toEqual([{ "2": { "credentials/0/secret": "aaaa-aaaa-aaaa-aaaa" } }]);
  });

  it("setzt das eigene Passwort nicht zurück: Die Abmeldung käme, bevor man das neue sieht", async () => {
    const { send, updates, ended } = setup("chef@firma.de");
    const response = await send("POST", "/employees/1/password");
    expect(response.status).toBe(400);
    expect(await response.json()).not.toHaveProperty("password");
    expect(updates).toEqual([]);
    expect(ended).toEqual([]);
  });

  it("nimmt beim Zurücksetzen Code und Passkeys in einem Schritt weg und meldet die Person ab", async () => {
    const { send, updates, ended } = setup("chef@firma.de", {
      credentials: {
        "0": { "@type": "Password", otpUrl: "****" },
        "1": { "@type": "Passkey" },
        "2": { "@type": "AppPassword" },
      },
    });
    expect((await send("DELETE", "/employees/2/two-factor")).status).toBe(200);
    expect(updates).toEqual([{ "2": { "credentials/0/otpUrl": null, "credentials/1": null } }]);
    expect(ended).toEqual(["anna@firma.de"]);
  });

  it("setzt auch ohne Passwort-Eintrag zurück und meldet ohne zweite Stufe nur ab", async () => {
    const passkey = setup("chef@firma.de", { credentials: { "0": { "@type": "Passkey" } } });
    expect((await passkey.send("DELETE", "/employees/2/two-factor")).status).toBe(200);
    expect(passkey.updates).toEqual([{ "2": { "credentials/0": null } }]);
    expect(passkey.ended).toEqual(["anna@firma.de"]);

    // Der zweite Versuch, nachdem das Abmelden scheiterte: Zu entfernen ist nichts mehr.
    const again = setup("chef@firma.de");
    expect((await again.send("DELETE", "/employees/2/two-factor")).status).toBe(200);
    expect(again.updates).toEqual([]);
    expect(again.ended).toEqual(["anna@firma.de"]);
    // Gemeinsame Postfächer haben keine zweite Stufe.
    expect((await again.send("DELETE", "/employees/g/two-factor")).status).toBe(404);
  });

  it("entfernt nichts Falsches, wenn die Person währenddessen selbst einen Passkey löscht", async () => {
    const PASSWORD = { "@type": "Password" };
    const PASSKEY = { "@type": "Passkey" };
    const APP_PASSWORD = { "@type": "AppPassword" };
    const { send, updates } = setup("chef@firma.de", {
      credentials: { "0": PASSWORD, "1": PASSKEY, "2": APP_PASSWORD, "3": PASSKEY },
      // Der erste Passkey ist weg, und Stalwart hat neu nummeriert: An seiner Stelle steht das App-Passwort.
      credentialsLater: { "0": PASSWORD, "1": APP_PASSWORD, "2": PASSKEY },
    });
    expect((await send("DELETE", "/employees/2/two-factor")).status).toBe(200);
    expect(updates).toEqual([{ "2": { "credentials/2": null } }]);
  });

  it("gives a reader every folder of a shared mailbox, but not a member", async () => {
    const { send, shared, updates, changedMailboxes } = setup("chef@firma.de");
    const response = await send("PATCH", "/mailboxes/g", {
      memberIds: ["1"],
      readerIds: ["1", "2"],
    });
    expect(response.status).toBe(200);
    // Its folder in Dokumente follows.
    expect(changedMailboxes).toEqual(["g"]);
    expect(updates).toEqual([{ "1": { "memberGroupIds/g": true } }]);
    expect(shared).toEqual([
      { inbox: { "shareWith/2": { mayReadItems: true, maySetSeen: true } } },
    ]);
    // A new description changes nobody's access.
    await send("PATCH", "/mailboxes/g", { description: "Anfragen" });
    expect(changedMailboxes).toEqual(["g"]);
  });

  it("keeps where a shared mailbox's sent mails go, read by everyone, set by the admin", async () => {
    const chef = setup("chef@firma.de");
    expect((await chef.send("PATCH", "/mailboxes/g", { sentCopy: "both" })).status).toBe(200);
    expect(chef.sentCopies.copies).toEqual({ g: "both" });
    expect((await chef.send("PATCH", "/mailboxes/g", { sentCopy: "elsewhere" })).status).toBe(400);
    // The default is not kept.
    await chef.send("PATCH", "/mailboxes/g", { sentCopy: "group" });
    expect(chef.sentCopies.copies).toEqual({});

    const anna = setup("anna@firma.de");
    anna.sentCopies.copies = { g: "sender" };
    expect(await (await anna.send("GET", "/sent-copies")).json()).toEqual({
      copies: { g: "sender" },
    });
    expect((await anna.send("PATCH", "/mailboxes/g", { sentCopy: "both" })).status).toBe(403);
    expect((await setup(null).send("GET", "/sent-copies")).status).toBe(401);
  });

  it("keeps when open mails of a shared mailbox are overdue, off at first", async () => {
    const chef = setup("chef@firma.de");
    expect(await (await chef.send("GET", "/open-deadlines")).json()).toEqual({ deadlines: {} });
    expect((await chef.send("PATCH", "/mailboxes/g", { openDeadline: 2 })).status).toBe(200);
    expect(chef.openDeadlines.saved).toEqual({ g: 2 });
    expect((await chef.send("PATCH", "/mailboxes/g", { openDeadline: 4 })).status).toBe(400);
    await chef.send("PATCH", "/mailboxes/g", { openDeadline: 0 });
    expect(chef.openDeadlines.saved).toEqual({});

    const email = "neu@firma.de";
    const created = await chef.send("POST", "/mailboxes", { email, openDeadline: 3 });
    expect(created.status).toBe(201);
    const { id } = (await created.json()) as { id: string };
    expect(chef.openDeadlines.saved).toEqual({ [id]: 3 });

    const anna = setup("anna@firma.de");
    anna.openDeadlines.saved = { g: 3 };
    expect(await (await anna.send("GET", "/open-deadlines")).json()).toEqual({
      deadlines: { g: 3 },
    });
    expect((await anna.send("PATCH", "/mailboxes/g", { openDeadline: 1 })).status).toBe(403);
    expect((await setup(null).send("GET", "/open-deadlines")).status).toBe(401);
  });

  it("gives everyone signed in the hint „Extern“ with the company's domains", async () => {
    const anna = setup("anna@firma.de");
    expect(await (await anna.send("GET", "/external-hint")).json()).toEqual({
      enabled: false,
      partners: [],
      trusted: [],
      domains: ["firma.de"],
    });
    expect((await setup(null).send("GET", "/external-hint")).status).toBe(401);
  });

  it("tells a member who else belongs to their shared mailboxes, nobody else", async () => {
    const anna = setup("anna@firma.de", { annaInInfo: true });
    expect(await (await anna.send("GET", "/mailbox-members")).json()).toEqual({
      members: { g: ["2"] },
    });
    // The admin is no member of info@: no list, even with the Firmenverwaltung.
    expect(await (await setup("chef@firma.de").send("GET", "/mailbox-members")).json()).toEqual({
      members: {},
    });
    expect((await setup(null).send("GET", "/mailbox-members")).status).toBe(401);
  });

  it("lets only the Firmenverwaltung switch the hint „Extern“ and name partners", async () => {
    const change = { enabled: true, partners: ["@Partner-Bau.de", "steuer.de", "partner-bau.de"] };
    const anna = setup("anna@firma.de");
    expect((await anna.send("PUT", "/external-hint", change)).status).toBe(403);
    expect(anna.hint().enabled).toBe(false);

    const chef = setup("chef@firma.de");
    const saved = await chef.send("PUT", "/external-hint", change);
    expect(await saved.json()).toEqual({
      enabled: true,
      partners: ["partner-bau.de", "steuer.de"],
    });
    expect(chef.hint()).toEqual({ enabled: true, partners: ["partner-bau.de", "steuer.de"] });
    const wrong = await chef.send("PUT", "/external-hint", { enabled: true, partners: ["kein"] });
    expect(wrong.status).toBe(400);
    expect(chef.hint().partners).toEqual(["partner-bau.de", "steuer.de"]);
  });

  it("lets everyone signed in read the trusted domains, only the Firmenverwaltung change them", async () => {
    const anna = setup("anna@firma.de");
    expect(
      (await anna.send("POST", "/external-hint/trusted", { domain: "weber-pr.de" })).status,
    ).toBe(403);
    expect((await anna.send("PUT", "/external-hint/trusted", { domains: ["x.de"] })).status).toBe(
      403,
    );
    expect(anna.trustedDomains()).toEqual([]);

    const chef = setup("chef@firma.de");
    const added = await chef.send("POST", "/external-hint/trusted", { domain: " @Weber-PR.de. " });
    expect(await added.json()).toEqual({ trusted: ["weber-pr.de"] });
    const listed = await chef.send("PUT", "/external-hint/trusted", {
      domains: ["schmitt.de", "weber-pr.de", "Schmitt.de"],
    });
    expect(await listed.json()).toEqual({ trusted: ["schmitt.de", "weber-pr.de"] });
    expect(chef.trustedDomains()).toEqual(["schmitt.de", "weber-pr.de"]);
    expect((await (await chef.send("GET", "/external-hint")).json()).trusted).toEqual([
      "schmitt.de",
      "weber-pr.de",
    ]);
    expect((await chef.send("POST", "/external-hint/trusted", { domain: "kein" })).status).toBe(
      400,
    );
    const empty = await chef.send("POST", "/external-hint/trusted", {});
    expect(await empty.json()).toEqual({ error: "Angaben unvollständig." });
    expect(
      (await chef.send("PUT", "/external-hint/trusted", { domains: ["a.de", "kein"] })).status,
    ).toBe(400);
    expect(chef.trustedDomains()).toEqual(["schmitt.de", "weber-pr.de"]);
  });

  it("lets everyone signed in read the Pflichtangaben, only the admin change them", async () => {
    const anna = setup("anna@firma.de");
    anna.footer.text = "Firma GmbH · HRB 1";
    expect(await (await anna.send("GET", "/legal-footer")).json()).toEqual({
      text: "Firma GmbH · HRB 1",
    });
    expect((await anna.send("PUT", "/legal-footer", { text: "x" })).status).toBe(403);
    expect(anna.footer.text).toBe("Firma GmbH · HRB 1");
    expect((await setup(null).send("GET", "/legal-footer")).status).toBe(401);
  });

  it("lets everyone signed in read the Vorlagen for the out-of-office reply, only the admin change them", async () => {
    const anna = setup("anna@firma.de");
    const urlaub = { title: "Urlaub", text: "{Name} ist bis {Bis} im Urlaub." };
    anna.vacation.templates = [urlaub];
    expect(await (await anna.send("GET", "/vacation-templates")).json()).toEqual({
      templates: [urlaub],
    });
    expect((await anna.send("PUT", "/vacation-templates", { templates: [] })).status).toBe(403);
    expect(anna.vacation.templates).toEqual([urlaub]);
    expect((await setup(null).send("GET", "/vacation-templates")).status).toBe(401);

    const chef = setup("chef@firma.de");
    const saved = await chef.send("PUT", "/vacation-templates", {
      templates: [{ title: " Krank ", text: "Nicht im Büro.\n" }],
    });
    expect(await saved.json()).toEqual({ templates: [{ title: "Krank", text: "Nicht im Büro." }] });
    expect(chef.vacation.templates).toEqual([{ title: "Krank", text: "Nicht im Büro." }]);
    const untitled = { templates: [{ title: "", text: "x" }] };
    expect((await chef.send("PUT", "/vacation-templates", untitled)).status).toBe(400);
    expect(chef.vacation.templates).toHaveLength(1);
  });

  it("takes a signature as large as Stalwart keeps one, counted in bytes", async () => {
    const { send } = setup("chef@firma.de");
    const status = async (html: string) =>
      (await send("PUT", "/signature", { html, text: "" })).status;
    expect(await status("a".repeat(100_000))).toBe(200);
    expect(await status("ü".repeat(50_000))).toBe(200);
    expect(await status("ü".repeat(50_001))).toBe(400);
  });

  it("keeps the Pflichtangaben tidied, and empty switches them off", async () => {
    const chef = setup("chef@firma.de");
    const saved = await chef.send("PUT", "/legal-footer", {
      text: "  Firma GmbH  \r\nHRB 1\n\n\n",
    });
    expect(await saved.json()).toEqual({ text: "Firma GmbH\nHRB 1" });
    expect(chef.footer.text).toBe("Firma GmbH\nHRB 1");
    await chef.send("PUT", "/legal-footer", { text: "" });
    expect(chef.footer.text).toBe("");
    expect((await chef.send("PUT", "/legal-footer", { text: "x".repeat(2001) })).status).toBe(400);
    expect((await chef.send("PUT", "/legal-footer", {})).status).toBe(400);
  });

  it("lets everyone signed in read the time for Abmelden nach Inaktivität, only the admin set it", async () => {
    const anna = setup("anna@firma.de");
    expect(await (await anna.send("GET", "/idle-logout")).json()).toEqual({ minutes: 0 });
    anna.idle.minutes = 30;
    expect(await (await anna.send("GET", "/idle-logout")).json()).toEqual({ minutes: 30 });
    expect((await anna.send("PUT", "/idle-logout", { minutes: 15 })).status).toBe(403);
    expect(anna.idle.minutes).toBe(30);
    expect((await setup(null).send("GET", "/idle-logout")).status).toBe(401);
  });

  it("lässt nur die Firmenverwaltung die Logos der Absender schalten", async () => {
    const chef = setup("chef@firma.de");
    expect(await (await chef.send("GET", "/sender-logos")).json()).toEqual({ enabled: true });
    expect((await chef.send("PUT", "/sender-logos", { enabled: "nein" })).status).toBe(400);
    expect((await chef.send("PUT", "/sender-logos", { enabled: false })).status).toBe(200);
    expect(await (await chef.send("GET", "/sender-logos")).json()).toEqual({ enabled: false });
    const anna = setup("anna@firma.de");
    expect((await anna.send("PUT", "/sender-logos", { enabled: false })).status).toBe(403);
  });

  it("takes only the times offered, and 0 switches it off", async () => {
    const chef = setup("chef@firma.de");
    const saved = await chef.send("PUT", "/idle-logout", { minutes: 60 });
    expect(await saved.json()).toEqual({ minutes: 60 });
    expect(chef.idle.minutes).toBe(60);
    expect((await chef.send("PUT", "/idle-logout", { minutes: 7 })).status).toBe(400);
    expect((await chef.send("PUT", "/idle-logout", { minutes: "15" })).status).toBe(400);
    expect((await chef.send("PUT", "/idle-logout", {})).status).toBe(400);
    expect(chef.idle.minutes).toBe(60);
    await chef.send("PUT", "/idle-logout", { minutes: 0 });
    expect(chef.idle.minutes).toBe(0);
  });

  it("lets everyone signed in read the address for Als Phishing melden, only the admin set it", async () => {
    const anna = setup("anna@firma.de");
    expect(await (await anna.send("GET", "/phishing-report")).json()).toEqual({ address: "" });
    anna.phishing.address = "it@firma.de";
    expect(await (await anna.send("GET", "/phishing-report")).json()).toEqual({
      address: "it@firma.de",
    });
    expect((await anna.send("PUT", "/phishing-report", { address: "x@y.de" })).status).toBe(403);
    expect((await setup(null).send("GET", "/phishing-report")).status).toBe(401);

    const chef = setup("chef@firma.de");
    const saved = await chef.send("PUT", "/phishing-report", { address: " IT@Dienstleister.de " });
    expect(await saved.json()).toEqual({ address: "it@dienstleister.de" });
    expect((await chef.send("PUT", "/phishing-report", { address: "keine" })).status).toBe(400);
    expect(chef.phishing.address).toBe("it@dienstleister.de");
    await chef.send("PUT", "/phishing-report", { address: "" });
    expect(chef.phishing.address).toBe("");
  });

  it("tells everyone signed in which Stalwart edition runs", async () => {
    expect(await (await setup("anna@firma.de").send("GET", "/edition")).json()).toEqual({
      edition: "enterprise",
    });
    expect((await setup(null).send("GET", "/edition")).status).toBe(401);
  });

  it("shows the Enterprise license to the admin only, and nothing without a license", async () => {
    expect(await (await setup("chef@firma.de").send("GET", "/license")).json()).toEqual({
      license: LICENSE,
    });
    expect((await setup("anna@firma.de").send("GET", "/license")).status).toBe(403);
    const community = setup("chef@firma.de", { community: true });
    expect(await (await community.send("GET", "/license")).json()).toEqual({ license: null });
  });

  it("lets only the admin set the assistant's key and model, and never shows the key", async () => {
    const key = "sk-ant-api03-abcdefghijklmnopqrstuvwxyz-WXYZ";
    expect((await setup("anna@firma.de").send("PUT", "/assistant", { apiKey: key })).status).toBe(
      403,
    );
    const chef = setup("chef@firma.de");
    expect(await (await chef.send("GET", "/assistant")).json()).toEqual({ assistant: null });
    // No key yet: a model alone is not enough.
    expect((await chef.send("PUT", "/assistant", { model: "claude-sonnet-5-5" })).status).toBe(400);
    const saved = await chef.send("PUT", "/assistant", { apiKey: key, model: "claude-sonnet-5-5" });
    expect(await saved.json()).toEqual({
      assistant: { model: "claude-sonnet-5-5", keyEnd: "WXYZ" },
    });
    // Another model, the key stays.
    await chef.send("PUT", "/assistant", { model: "claude-haiku-5-5" });
    expect(chef.assistant.setting).toEqual({ apiKey: key, model: "claude-haiku-5-5" });
    expect(JSON.stringify(await (await chef.send("GET", "/assistant")).json())).not.toContain(
      "abcdefghijklmnop",
    );
    expect((await chef.send("PUT", "/assistant", { apiKey: key, model: "gpt-5" })).status).toBe(
      400,
    );
    await chef.send("DELETE", "/assistant");
    expect(chef.assistant.setting).toBeNull();
  });
});
