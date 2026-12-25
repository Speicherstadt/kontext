// @vitest-environment node
/**
 * Wiedervorlagen und Erinnerungen, deren Unterhaltung Stalwart bis zum Zeitpunkt mit einer anderen
 * zusammengelegt hat (#735): Die Mail hat eine neue Kennung, Kontext kennt die alte.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Env } from "../env";
import { memorySnoozeStore } from "./memory-store";
import { RESURFACED } from "./snooze";
import { createSnoozeWaker } from "./waker";

// biome-ignore lint/suspicious/noExplicitAny: Attrappe, die Argumente sind je Aufruf andere
type Args = Record<string, any>;
type Call = [string, Args, string];
type Mail = {
  id: string;
  mailboxIds: Record<string, true>;
  keywords: Record<string, true>;
  threadId: string;
  receivedAt: string;
  from: { name: null; email: string }[];
  [property: string]: unknown;
};

/** Als die Zeit gemerkt wurde, und als sie fällig ist. */
const [PUT_AT, NOW] = [new Date("2026-12-20T10:00:00Z"), new Date("2026-12-24T10:00:00Z")];
// Dieselbe Mail vor und nach dem Zusammenlegen, wie am echten Stalwart 1.3.2 gesehen.
const [OLD, NEW] = ["caaaaaar", "buaaaaar"];
const MESSAGE_ID = "angebot@weber.test";

const mail = (id: string, folder: string, more: Partial<Mail> = {}): Mail => ({
  id,
  mailboxIds: { [folder]: true },
  keywords: { $seen: true },
  threadId: "t",
  // Die Uhren beider Server gehen nicht ganz gleich.
  receivedAt: "2026-12-20T10:02:00Z",
  subject: "Angebot",
  from: [{ name: null, email: "jonas@weber.test" }],
  to: [{ name: null, email: "kunde@example.test" }],
  messageId: [MESSAGE_ID],
  ...more,
});

const answer = (id: string) =>
  mail(id, "inbox", {
    from: [{ name: null, email: "kunde@example.test" }],
    messageId: ["antwort@example.test"],
    inReplyTo: [MESSAGE_ID],
    receivedAt: "2026-12-23T10:00:00Z",
  });

/**
 * Kleiner Stalwart 1.3.2 für `fetch`: Email/get und Email/set kennen nur die jetzige Kennung
 * (`email_by_jmap_id`, crates/email/src/cache/email.rs). `broken` antwortet mit einem Fehler,
 * `missing` lässt die Antwort weg; beides nach dem Namen oder nach der Kennung des Aufrufs.
 */
const stalwart = (accounts: Record<string, Mail[]>) => {
  const [broken, missing] = [new Set<string>(), new Set<string>()];
  const updated: string[] = [];
  const queries: Args[] = [];
  const answerTo = (name: string, args: Args, last?: Args | null): Args | null => {
    const mails = accounts[args.accountId] ?? [];
    if (name === "Mailbox/query") return { ids: [args.filter.role] };
    if (name === "Email/query") {
      queries.push(args);
      const { inMailbox, after, before: until } = args.filter;
      const found = mails.filter(
        (one) =>
          (!inMailbox || one.mailboxIds[inMailbox]) &&
          (!after || Date.parse(one.receivedAt) >= Date.parse(after)) &&
          (!until || Date.parse(one.receivedAt) < Date.parse(until)),
      );
      const start = args.anchor ? found.findIndex(({ id }) => id === args.anchor) + 1 : 0;
      return { ids: found.slice(start, start + args.limit).map(({ id }) => id) };
    }
    // Eine Rückreferenz auf eine gescheiterte Antwort scheitert auch (RFC 8620 §3.7).
    if (!args.ids && !args.update && !last) return null;
    if (name === "Thread/get") {
      const emailIds = mails
        .filter(({ threadId }) => last?.list.some((one: Mail) => one.threadId === threadId))
        .map(({ id }) => id);
      return { list: [{ id: "t", emailIds }] };
    }
    if (name === "Email/get") {
      const ids: string[] = args.ids ?? last?.ids ?? last?.list[0].emailIds;
      return { list: mails.filter(({ id }) => ids.includes(id)) };
    }
    for (const [id, patch] of Object.entries<Args>(args.update)) {
      const one = mails.find((candidate) => candidate.id === id);
      if (!one) return { notUpdated: { [id]: { description: "notFound" } } };
      updated.push(`${args.accountId}/${id}`);
      for (const [path, value] of Object.entries(patch)) {
        const [field, key] = path.split("/") as ["mailboxIds" | "keywords", string];
        if (value) one[field][key] = true;
        else delete one[field][key];
      }
    }
    return { updated: {} };
  };
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    if (url.endsWith("/jmap/session"))
      return Response.json({
        apiUrl: "https://public/jmap/",
        accounts: Object.fromEntries(Object.keys(accounts).map((id) => [id, { isPersonal: true }])),
      });
    const { methodCalls } = JSON.parse(String(init?.body)) as { methodCalls: Call[] };
    const answers: (Args | null)[] = [];
    const methodResponses = methodCalls.flatMap(([name, args, id]) => {
      if (missing.has(name) || missing.has(id)) return [];
      const isBroken = broken.has(name) || broken.has(id);
      const given = isBroken ? null : answerTo(name, args, answers.at(-1));
      answers.push(given);
      return [given ? [name, given, id] : ["error", {}, id]];
    });
    return Response.json({ methodResponses });
  });
  return { broken, missing, updated, queries, accounts };
};

/** Der Wecker auf dem Speicher im Arbeitsspeicher, mit einer gemerkten Zeit je Mail. */
const remembered = async (mails = [{ accountId: "info", emailId: OLD }], noReply = false) => {
  const { store } = memorySnoozeStore();
  vi.setSystemTime(PUT_AT);
  const until = new Date(NOW.getTime() - 60_000).toISOString();
  await store.put(
    mails.map((one) => ({ ...one, until, by: "jonas", noReply })),
    "u-jonas",
  );
  vi.setSystemTime(NOW);
  const notify = vi.fn(async (_ids: string[], _notice: { url: string; tag?: string }) => undefined);
  const { tick } = createSnoozeWaker({
    env: { STALWART_URL: "http://stalwart" } as Env,
    grants: { accessToken: async () => "token" },
    store: { ...store, sessionsFor: async () => [{ sessionId: "s", userId: "u-jonas" }] },
    notify,
  });
  const left = async () => (await store.list("info")).map(({ emailId }) => emailId);
  return { tick, notify, left };
};

const LINK = { url: `/mail/info/inbox?email=${NEW}`, tag: `mail-${NEW}` };

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Wiedervorlage nach dem Zusammenlegen", () => {
  it("kommt ungelesen in den Posteingang, die Meldung öffnet sie, die Zeit ist erledigt", async () => {
    const back = mail(NEW, "snoozed");
    stalwart({ info: [mail("buaaaaas", "snoozed"), back] });
    const { tick, notify, left } = await remembered();
    await tick();
    expect(back.mailboxIds).toEqual({ inbox: true });
    expect(back.keywords).toEqual({ [RESURFACED]: true });
    expect(notify).toHaveBeenCalledExactlyOnceWith(["jonas"], expect.objectContaining(LINK));
    expect(await left()).toEqual([]);
  });

  it("findet sie auch hinter vielen anderen", async () => {
    const others = Array.from("bcdefghijklmnopq").flatMap((a) =>
      Array.from("bcdefghijk").map((b) => mail(`daaaaa${a}${b}`, "snoozed")),
    );
    const server = stalwart({ info: [...others, mail(NEW, "snoozed")] });
    await (await remembered()).tick();
    expect(server.updated).toEqual([`info/${NEW}`]);
  });

  it("bleibt eine von Hand verschobene oder gelöschte, wo sie ist; ihre Zeit wird vergessen", async () => {
    for (const mails of [[mail(NEW, "archive")], [mail(OLD, "archive")], []]) {
      const server = stalwart({ info: mails });
      const { tick, notify, left } = await remembered();
      await tick();
      expect(server.updated).toEqual([]);
      expect(notify).not.toHaveBeenCalled();
      expect(await left()).toEqual([]);
    }
  });

  it("verschiebt nie eine andere: gleiche Unterhaltung, anderes Konto, fremde Kennung", async () => {
    const server = stalwart({
      info: [mail("buaaaaas", "snoozed"), mail("Mbuaaaaar", "snoozed")],
      jonas: [mail(NEW, "snoozed")],
    });
    const { tick } = await remembered([
      { accountId: "info", emailId: OLD },
      { accountId: "info", emailId: "Mcaaaaaar" },
    ]);
    await tick();
    expect(server.updated).toEqual([]);
  });
});

describe("Erinnerung nach dem Zusammenlegen", () => {
  const reminded = () => remembered(undefined, true);

  it("erinnert ohne Antwort, die Meldung öffnet die Mail", async () => {
    const sent = mail(NEW, "sent");
    // Eine zweite eigene Mail im Gespräch ist keine Antwort.
    stalwart({ info: [sent, mail("buaaaaas", "sent", { inReplyTo: [MESSAGE_ID] })] });
    const { tick, notify, left } = await reminded();
    await tick();
    expect(sent.mailboxIds).toEqual({ sent: true, inbox: true });
    expect(sent.keywords).toEqual({ [RESURFACED]: true });
    expect(notify).toHaveBeenCalledExactlyOnceWith(["jonas"], expect.objectContaining(LINK));
    expect(await left()).toEqual([]);
  });

  it("zählt die Antwort, die das Zusammenlegen auslöste", async () => {
    const server = stalwart({ info: [mail(NEW, "sent"), answer("buaaaaas")] });
    const { tick, left } = await reminded();
    await tick();
    expect(server.updated).toEqual([]);
    expect(await left()).toEqual([]);
  });

  it("bleibt gemerkt, solange die Mail noch in „Geplant“ liegt", async () => {
    const sent = mail(NEW, "scheduled");
    stalwart({ info: [sent] });
    const { tick, left } = await reminded();
    await tick();
    expect(await left()).toEqual([OLD]);
    sent.mailboxIds = { sent: true };
    await tick();
    expect(sent.mailboxIds).toEqual({ sent: true, inbox: true });
    expect(await left()).toEqual([]);
  });

  it("sucht nur unter den Mails aus der Zeit, als sie gemerkt wurde", async () => {
    const old = mail("daaaaaab", "sent", { receivedAt: "2026-12-01T10:00:00Z" });
    const server = stalwart({ info: [old, mail(NEW, "sent")] });
    await (await reminded()).tick();
    expect(server.queries.map(({ filter }) => filter)).toEqual([
      { after: "2026-12-20T09:00:00.000Z", before: "2026-12-20T11:00:00.000Z" },
    ]);
  });

  it("bleibt eine von Hand verschobene, wo sie ist; ihre Zeit wird vergessen", async () => {
    const server = stalwart({ info: [mail(NEW, "archive")] });
    const { tick, left } = await reminded();
    await tick();
    expect(server.updated).toEqual([]);
    expect(await left()).toEqual([]);
  });
});

/** Jeder Aufruf, dessen Antwort über das Vergessen entscheidet (Name oder Kennung im Aufruf). */
const DECIDING = {
  Wiedervorlage: ["Mailbox/query", "s", "Email/get", "Email/query", "Email/set"],
  Erinnerung: ["Mailbox/query", "s", "p", "Email/get", "Thread/get", "Email/query", "Email/set"],
};

describe("ein Fehler oder eine halbe Antwort lässt die Zeit gemerkt", () => {
  for (const [kind, methods] of Object.entries(DECIDING))
    for (const method of methods)
      for (const how of ["broken", "missing"] as const)
        it(`${kind}: ${method} ${how}`, async () => {
          const isReminder = kind === "Erinnerung";
          const one = mail(NEW, isReminder ? (method === "p" ? "scheduled" : "sent") : "snoozed");
          const server = stalwart({ info: [one] });
          const { tick, left } = await remembered(undefined, isReminder);
          server[how].add(method);
          await tick();
          expect(await left()).toEqual([OLD]);
          server[how].clear();
          one.mailboxIds = { [isReminder ? "sent" : "snoozed"]: true };
          await tick();
          expect(one.mailboxIds).toHaveProperty("inbox");
          expect(await left()).toEqual([]);
        });

  it("auch wenn die Mail unter ihrer alten Kennung noch da ist", async () => {
    for (const method of ["s", "Email/get"]) {
      const server = stalwart({ info: [mail(OLD, "snoozed")] });
      const { tick, left } = await remembered();
      server.broken.add(method);
      await tick();
      expect(await left()).toEqual([OLD]);
    }
  });

  it("auch wenn die Suche die Mail nennt, das Lesen sie aber nicht mehr findet", async () => {
    // Zwischen beiden Aufrufen noch einmal zusammengelegt.
    const server = stalwart({ info: [mail(NEW, "snoozed")] });
    const real = globalThis.fetch;
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      const response = await real(url, init);
      if (!String(init?.body).includes("Email/query")) return response;
      const body = (await response.json()) as { methodResponses: Call[] };
      for (const [name, result] of body.methodResponses) if (name === "Email/get") result.list = [];
      return Response.json(body);
    });
    const { tick, left } = await remembered();
    await tick();
    expect(server.updated).toEqual([]);
    expect(await left()).toEqual([OLD]);
  });
});
