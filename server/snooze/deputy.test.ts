// @vitest-environment node
/**
 * Wer angemeldet ist, wenn eine Wiedervorlage oder Erinnerung fällig ist, und was er davon sieht
 * (#740): Vergessen wird die Zeit nur mit einer Anmeldung, die es sicher weiß.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Env } from "../env";
import { memorySnoozeStore } from "./memory-store";
import { RESURFACED } from "./snooze";
import { createSnoozeWaker } from "./waker";

// biome-ignore lint/suspicious/noExplicitAny: Attrappe, die Argumente sind je Aufruf andere
type Args = Record<string, any>;
type Person = {
  /** Der Kontoinhaber selbst oder ein Mitglied der Gruppe: sieht alles. */
  is?: "owner" | "member";
  /** Ordner, die sie nicht sieht, und solche, deren Mails sie nicht lesen darf (IMAP-Recht „l“). */
  hidden?: string[];
  unreadable?: string[];
  /** Darf nur lesen: Stalwart lehnt Email/set ab. */
  readsOnly?: boolean;
  /** Scheitert ganz (HTTP 500) oder bei diesen Methoden. */
  broken?: true | string[];
};
type Mail = { id: string; folders: string[]; keywords: Record<string, true>; answers?: string };

const ACCOUNT = "vera";
const MESSAGE_ID = "angebot@weber.test";
const FOLDERS = ["inbox", "sent", "drafts", "archive", "snoozed", "scheduled"];
const vera: Person = { is: "owner" };

const mailIn = (folder: string, more: Partial<Mail> = {}): Mail => ({
  id: "m1",
  folders: [folder],
  keywords: {},
  ...more,
});

const capabilities = (isMember: boolean) => ({
  "urn:ietf:params:jmap:calendars": { mayCreateCalendar: isMember },
});

/** Antworten wie Stalwart 1.3.2: mailbox/query.rs, mailbox/get.rs, email/get.rs, email/set.rs. */
const stalwart = (people: Record<string, Person>, mails: Mail[], folders = FOLDERS) => {
  const updatedBy: string[] = [];
  const answerFor = (name: string, person: Person) => (method: string, args: Args) => {
    const { hidden = [], unreadable = [], readsOnly, broken = [] } = person;
    if (broken === true || broken.includes(method)) return null;
    const visible = folders.filter((folder) => person.is || !hidden.includes(folder));
    const readable = visible.filter((folder) => !unreadable.includes(folder));
    const shown = (mail: Mail) => {
      const mailboxIds = mail.folders.filter((folder) => readable.includes(folder));
      return {
        id: mail.id,
        mailboxIds: Object.fromEntries(mailboxIds.map((folder) => [folder, true])),
        keywords: mail.keywords,
        subject: "Angebot",
        from: [{ name: null, email: mail.answers ? "kunde@example.test" : "vera@weber.test" }],
        to: [],
        messageId: [mail.answers ? "antwort@example.test" : MESSAGE_ID],
        inReplyTo: mail.answers ? [mail.answers] : null,
        references: null,
      };
    };
    const seen = mails
      .filter((mail) => mail.folders.some((folder) => readable.includes(folder)))
      .map(shown);
    if (method === "Mailbox/query")
      return { ids: visible.filter((folder) => folder === args.filter.role) };
    if (method === "Mailbox/get")
      return {
        list: visible.map((role) => ({
          id: role,
          role,
          myRights: { mayReadItems: readable.includes(role), mayAddItems: !readsOnly },
        })),
      };
    if (method === "Email/query") return { ids: [] };
    if (method === "Thread/get")
      return { list: seen.length ? [{ id: "t", emailIds: seen.map(({ id }) => id) }] : [] };
    if (method === "Email/get")
      return { list: seen.filter(({ id }) => !args.ids || args.ids.includes(id)) };
    const [[id, patch]] = Object.entries<Args>(args.update) as [[string, Args]];
    if (readsOnly) return { notUpdated: { [id]: { description: "Not allowed" } } };
    updatedBy.push(name);
    const mail = mails.find((one) => one.id === id)!;
    const changes = Object.entries(patch).filter(([path]) => path.startsWith("mailboxIds/"));
    mail.folders = [
      ...mail.folders.filter((folder) => patch[`mailboxIds/${folder}`] !== null),
      ...changes.filter(([, value]) => value).map(([path]) => path.split("/")[1]!),
    ];
    mail.keywords = patch[`keywords/${RESURFACED}`] ? { [RESURFACED]: true } : {};
    return { updated: {} };
  };
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    const name = new Headers(init.headers).get("authorization")!.slice(7);
    const person = people[name]!;
    if (url.endsWith("/jmap/session"))
      return Response.json({
        apiUrl: "https://public/jmap/",
        accounts: {
          [ACCOUNT]: {
            isPersonal: person.is === "owner",
            isReadOnly: false,
            accountCapabilities: capabilities(Boolean(person.is)),
          },
        },
      });
    if (person.broken === true) return new Response(null, { status: 500 });
    const { methodCalls } = JSON.parse(String(init.body)) as {
      methodCalls: [string, Args, string][];
    };
    const answer = answerFor(name, person);
    return Response.json({
      methodResponses: methodCalls.map(([method, args, id]) => {
        const given = answer(method, args);
        return [given ? method : "error", given ?? {}, id];
      }),
    });
  });
  return { updatedBy };
};

type Setup = { noReply?: boolean; folders?: string[]; mails?: Mail[] };

/** Eine fällige Zeit von Vera für `m1`; angemeldet sind `people`, in dieser Reihenfolge. */
const setUp = async (
  people: Record<string, Person>,
  mail: Mail | null,
  { noReply = false, folders, mails = [] }: Setup = {},
) => {
  const server = stalwart(people, [...(mail ? [mail] : []), ...mails], folders);
  const { store } = memorySnoozeStore();
  const until = new Date(Date.now() - 1000).toISOString();
  await store.put([{ accountId: ACCOUNT, emailId: "m1", until, by: "vera", noReply }], "u-vera");
  const notify = vi.fn(async (_ids: string[], _notice: { body: string }) => undefined);
  const { tick } = createSnoozeWaker({
    env: { STALWART_URL: "http://stalwart" } as Env,
    grants: { accessToken: async (sessionId) => sessionId },
    store: {
      ...store,
      sessionsFor: async () =>
        Object.keys(people).map((name) => ({ sessionId: name, userId: `u-${name}` })),
    },
    notify,
  });
  const isKept = async () => (await store.list(ACCOUNT)).length > 0;
  return { ...server, tick, notify, isKept, people };
};

beforeEach(() => void vi.spyOn(console, "warn").mockImplementation(() => undefined));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Wiedervorlage, wenn eine Vertretung angemeldet ist", () => {
  const blind: Person = { hidden: ["snoozed"] };

  it("bleibt gemerkt, solange nur sie da ist und „Wiedervorlage“ nicht sieht", async () => {
    const mail = mailIn("snoozed");
    const { tick, notify, isKept, people } = await setUp({ max: blind }, mail);
    await tick();
    expect(mail.folders).toEqual(["snoozed"]);
    expect(await isKept()).toBe(true);
    people.vera = vera;
    await tick();
    await tick();
    expect(mail.folders).toEqual(["inbox"]);
    expect(notify).toHaveBeenCalledOnce();
    expect(await isKept()).toBe(false);
  });

  it("fragt im selben Takt die nächste Anmeldung", async () => {
    for (const next of [{}, vera, { is: "member" }] satisfies Person[]) {
      const mail = mailIn("snoozed");
      const { tick, updatedBy, isKept } = await setUp({ max: blind, anna: next }, mail);
      await tick();
      expect(mail.folders).toEqual(["inbox"]);
      expect(updatedBy).toEqual(["anna"]);
      expect(await isKept()).toBe(false);
    }
  });

  it("nennt den Fehler der nächsten Anmeldung im Log, obwohl sie selbst nichts entscheidet", async () => {
    const people = { max: blind, anna: { broken: ["Email/set"] } };
    const { tick, isKept } = await setUp(people, mailIn("snoozed"));
    await tick();
    expect(await isKept()).toBe(true);
    expect(console.warn).toHaveBeenCalledExactlyOnceWith("Wiedervorlage m1: Email/set");
  });

  it("kommt mit ihr zurück, wenn sie den Ordner sieht", async () => {
    const mail = mailIn("snoozed");
    const { tick, notify, isKept } = await setUp({ max: {} }, mail);
    await tick();
    expect(mail.folders).toEqual(["inbox"]);
    expect(notify).toHaveBeenCalledOnce();
    expect(await isKept()).toBe(false);
  });

  it("wird vergessen, wenn sie den Ordner sieht und die Mail nicht darin liegt", async () => {
    for (const mail of [mailIn("archive"), null]) {
      const { tick, updatedBy, isKept } = await setUp({ max: {} }, mail);
      await tick();
      expect(updatedBy).toEqual([]);
      expect(await isKept()).toBe(false);
    }
  });

  it("bleibt gemerkt, wenn sie den Ordner zwar sieht, seine Mails aber nicht lesen darf", async () => {
    const { tick, isKept } = await setUp({ max: { unreadable: ["snoozed"] } }, mailIn("snoozed"));
    await tick();
    expect(await isKept()).toBe(true);
  });

  it("bleibt gemerkt, wenn Stalwart ihre Rechte nicht nennt", async () => {
    const { tick, isKept } = await setUp({ max: { broken: ["Mailbox/get"] } }, null);
    await tick();
    expect(await isKept()).toBe(true);
  });

  it("wird ohne den Ordner von der Person selbst oder einem Mitglied vergessen", async () => {
    const folders = FOLDERS.filter((role) => role !== "snoozed");
    for (const is of ["owner", "member"] as const)
      for (const mail of [mailIn("archive"), null]) {
        const { tick, isKept } = await setUp({ max: blind, anna: { is } }, mail, { folders });
        await tick();
        expect(await isKept()).toBe(false);
      }
  });
});

describe("Erinnerung, wenn eine Vertretung angemeldet ist", () => {
  const noReply = true;

  it("bleibt gemerkt, solange sie „Gesendet“ oder „Geplant“ nicht sieht", async () => {
    for (const role of ["sent", "scheduled"]) {
      const mail = mailIn(role);
      const { tick, notify, isKept, people } = await setUp({ max: { hidden: [role] } }, mail, {
        noReply,
      });
      await tick();
      expect(await isKept()).toBe(true);
      mail.folders = ["sent"];
      people.vera = vera;
      await tick();
      expect(mail.folders).toEqual(["sent", "inbox"]);
      expect(notify).toHaveBeenCalledOnce();
      expect(await isKept()).toBe(false);
    }
  });

  it("wird vergessen, wenn sie beide Ordner sieht und die Mail nicht darin liegt", async () => {
    for (const mail of [mailIn("archive"), null]) {
      const { tick, isKept } = await setUp({ max: {} }, mail, { noReply });
      await tick();
      expect(await isKept()).toBe(false);
    }
  });

  // „Geplant“ entsteht erst mit der ersten geplanten Mail; meist gibt es den Ordner nicht.
  it("braucht „Geplant“ nicht, wenn sie die Mail sieht", async () => {
    const without = { noReply, folders: FOLDERS.filter((role) => role !== "scheduled") };
    const sent = mailIn("sent");
    const unanswered = await setUp({ max: {} }, sent, without);
    await unanswered.tick();
    expect(sent.folders).toEqual(["sent", "inbox"]);
    expect(await unanswered.isKept()).toBe(false);

    const answer = mailIn("inbox", { id: "m2", answers: MESSAGE_ID });
    const takenBack = mailIn("drafts", { keywords: { $draft: true } });
    for (const [mail, mails] of [
      [mailIn("sent"), [answer]],
      [takenBack, []],
    ] as [Mail, Mail[]][]) {
      const { tick, updatedBy, isKept } = await setUp({ max: {} }, mail, { ...without, mails });
      await tick();
      expect(updatedBy).toEqual([]);
      expect(await isKept()).toBe(false);
    }
  });
});

describe("ein Fehler mit einer Anmeldung", () => {
  for (const [title, failing] of [
    ["sie darf nur lesen", { readsOnly: true }],
    ["Stalwart antwortet ihr nicht", { broken: true }],
    ["sie sieht nur den Kalender", { hidden: FOLDERS }],
  ] satisfies [string, Person][])
    for (const noReply of [false, true])
      it(`hält die nächste nicht auf: ${title}, ${noReply ? "Erinnerung" : "Wiedervorlage"}`, async () => {
        const mail = mailIn(noReply ? "sent" : "snoozed");
        const both = await setUp({ max: failing, vera }, mail, { noReply });
        await both.tick();
        expect(mail.folders).toContain("inbox");
        expect(both.updatedBy).toEqual(["vera"]);
        expect(both.notify).toHaveBeenCalledOnce();
        expect(await both.isKept()).toBe(false);

        const alone = await setUp({ max: failing }, mailIn(noReply ? "sent" : "snoozed"), {
          noReply,
        });
        await alone.tick();
        expect(await alone.isKept()).toBe(true);
        expect(alone.notify).not.toHaveBeenCalled();
      });

  it("verschiebt nichts doppelt, wenn nur die Meldung scheitert", async () => {
    const mail = mailIn("snoozed");
    const { tick, notify, updatedBy, isKept } = await setUp({ vera, anna: { is: "member" } }, mail);
    notify.mockRejectedValue(new Error("Push"));
    await tick();
    await tick();
    expect(updatedBy).toEqual(["vera"]);
    expect(notify).toHaveBeenCalledOnce();
    expect(await isKept()).toBe(false);
  });
});
