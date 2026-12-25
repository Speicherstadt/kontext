// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { ASSIGNMENT_NAMESPACE, assignmentConditions } from "../../src/lib/assignment";
import type { OpenDeadlines } from "../../src/lib/open-deadline";
import type { UserJmap } from "../external/user-jmap";
import type { Notice } from "../push/pusher";
import { createOverdueReminder } from "./reminder";

type Mail = {
  id: string;
  threadId: string;
  receivedAt: string;
  subject: string;
  from: { name: string | null; email: string }[];
  mailboxIds: Record<string, boolean>;
  keywords: Record<string, boolean>;
  metadata?: Record<string, Record<string, unknown>>;
};

const mail = (id: string, receivedAt: string, change: Partial<Mail> = {}): Mail => ({
  id,
  threadId: `t-${id}`,
  receivedAt,
  subject: `Betreff ${id}`,
  from: [{ name: "Petra Keller", email: "petra@keller.test" }],
  mailboxIds: { in: true },
  keywords: {},
  ...change,
});
const assigned = (assignee: string) => ({ metadata: { [ASSIGNMENT_NAMESPACE]: { assignee } } });

/** Dienstag, 15 Uhr in Berlin; bei einem Tag Frist liegt die Grenze am Montag um 15 Uhr. */
const NOW = new Date("2026-12-08T14:00:00Z");
const BEFORE = "2026-12-07T13:00:00.000Z";
const AFTER = "2026-12-07T15:00:00.000Z";

type Access = "member" | "reader" | "none" | "signedOut";

const world = (
  options: {
    mails?: Mail[];
    deadlines?: OpenDeadlines;
    people?: Record<string, Access>;
    off?: Record<string, string[]>;
  } = {},
) => {
  const state = {
    mails: options.mails ?? [],
    deadlines: options.deadlines ?? { info: 1 },
    people: options.people ?? { jonas: "member", anna: "member" },
    told: {} as Record<string, string>,
    now: NOW,
    broken: false,
    down: false,
    pushFails: false,
  };
  const sent: { to: string[]; notice: Notice }[] = [];
  const asked: string[] = [];
  const queries: Record<string, unknown>[] = [];
  const signedIn: string[] = [];

  const answer = (person: string, name: string, args: Record<string, unknown>) => {
    asked.push(`${person} ${name}`);
    if (state.broken) return undefined;
    if (name === "Mailbox/query") {
      const { role } = args.filter as { role: string };
      return { ids: [role === "inbox" ? "in" : "out"] };
    }
    if (name === "Email/query") {
      queries.push(args);
      const { conditions } = args.filter as { conditions: Record<string, string>[] };
      const { after = "", before = "" } = Object.assign({}, ...conditions);
      const found = state.mails.filter(
        (one) => one.mailboxIds.in && one.receivedAt >= after && one.receivedAt < before,
      );
      return { ids: found.map(({ id }) => id).slice(0, args.limit as number) };
    }
    if (name === "Thread/get") {
      const ids = args.ids as string[];
      return {
        list: ids.map((id) => ({
          id,
          emailIds: state.mails.filter((one) => one.threadId === id).map((one) => one.id),
        })),
      };
    }
    return { list: state.mails.filter(({ id }) => (args.ids as string[]).includes(id)) };
  };

  const signIn = async (sessionId: string) => {
    signedIn.push(sessionId);
    // Wie auth.ts, solange Stalwart nicht antwortet.
    if (state.down) throw new Error("Stalwart antwortet nicht");
    const access = state.people[sessionId];
    if (!access || access === "signedOut") return null;
    const mayCreateCalendar = access === "member";
    return {
      session: {
        accounts: {
          [sessionId]: { name: `${sessionId}@firma.de`, isPersonal: true },
          ...(access === "none"
            ? {}
            : {
                info: {
                  name: "info@firma.de",
                  isPersonal: false,
                  accountCapabilities: { "urn:ietf:params:jmap:calendars": { mayCreateCalendar } },
                },
              }),
        },
        primaryAccounts: { "urn:ietf:params:jmap:mail": sessionId },
      },
      call: (async (calls: [string, Record<string, unknown>, string][]) =>
        calls.map(([name, args]) => answer(sessionId, name, args))) as UserJmap["call"],
    };
  };

  /** Der Dienst, wie er nach einem Neustart wieder anfängt: Es bleibt nur, was gespeichert ist. */
  const start = () =>
    createOverdueReminder({
      store: {
        openDeadlines: async () => state.deadlines,
        toldUntil: async () => state.told,
        saveToldUntil: async (accountId, until) => {
          state.told = { ...state.told, [accountId]: until };
        },
      },
      sessionsFor: async () =>
        Object.keys(state.people).map((sessionId) => ({ sessionId, userId: `u-${sessionId}` })),
      signIn,
      mailboxesOff: async (memberId) => options.off?.[memberId] ?? [],
      notify: async (to, notice) => {
        if (state.pushFails) throw new Error("abgestürzt");
        sent.push({ to, notice });
      },
      now: () => state.now,
    });
  return { state, sent, asked, queries, signedIn, start };
};

/** Schon einmal gelaufen, damit nur noch das Neue zählt. */
const running = async (options: Parameters<typeof world>[0] = {}) => {
  const w = world(options);
  w.state.told = { info: "2026-12-07T08:00:00.000Z" };
  return w;
};

const told = (w: ReturnType<typeof world>) =>
  w.sent.flatMap(({ to, notice }) => to.map((person) => `${person}: ${notice.title}`)).sort();

describe("an offene Mails erinnern", () => {
  it("sagt es jedem Mitglied einmal, auch nach einem Neustart", async () => {
    const w = await running({ mails: [mail("m1", BEFORE), mail("m2", AFTER)] });
    await w.start().tick();
    expect(told(w)).toEqual(["anna: Noch offen: Petra Keller", "jonas: Noch offen: Petra Keller"]);
    expect(w.sent[0]?.notice).toMatchObject({
      body: "Betreff m1 – seit mehr als einem Arbeitstag in info@firma.de",
      url: "/mail/info/inbox?email=m1",
    });
    await w.start().tick();
    w.state.now = new Date(NOW.getTime() + 60_000);
    await w.start().tick();
    expect(w.sent).toHaveLength(1);
  });

  it("sagt es nur der zuständigen Person", async () => {
    const w = await running({ mails: [mail("m1", BEFORE, assigned("anna"))] });
    await w.start().tick();
    expect(told(w)).toEqual(["anna: Noch offen: Petra Keller"]);
  });

  it("schickt beim Einschalten bei hunderten alten eine Meldung je Person", async () => {
    const old = Array.from({ length: 350 }, (_, i) => mail(`m${i}`, "2026-11-02T09:00:00.000Z"));
    const w = world({ mails: [...old, mail("a", BEFORE, assigned("anna"))] });
    await w.start().tick();
    expect(w.sent.map(({ to, notice }) => [to, notice.title, notice.body])).toEqual([
      [["jonas"], "350 Mails noch offen", "Seit mehr als einem Arbeitstag in info@firma.de"],
      [["anna"], "351 Mails noch offen", "Seit mehr als einem Arbeitstag in info@firma.de"],
    ]);
    expect(w.sent[0]?.notice.url).toBe("/mail/info/inbox?assigned=open");
    await w.start().tick();
    expect(w.sent).toHaveLength(2);
  });

  it("liest bei sehr vielen nicht alle und sagt „mindestens“", async () => {
    const old = Array.from({ length: 700 }, (_, i) => mail(`m${i}`, "2026-11-02T09:00:00.000Z"));
    const w = world({ mails: old, people: { jonas: "member" } });
    await w.start().tick();
    expect(w.sent[0]?.notice.title).toBe("Mindestens 500 Mails noch offen");
  });

  it("schweigt bei beantworteten, erledigten und automatischen", async () => {
    const later = { threadId: "t-m1", mailboxIds: { out: true } };
    const w = await running({
      mails: [
        mail("m1", BEFORE),
        mail("r1", AFTER, later),
        mail("m2", BEFORE, { "header:List-Id:asText": "<news>" } as Partial<Mail>),
      ],
    });
    await w.start().tick();
    expect(w.sent).toEqual([]);
  });

  it("erreicht nur Mitglieder: niemanden, der nur liest, nichts mehr sieht oder abgemeldet ist", async () => {
    const w = await running({
      mails: [mail("m1", BEFORE), mail("m2", BEFORE, assigned("eva"))],
      people: { lea: "reader", eva: "none", max: "signedOut", jonas: "member" },
    });
    await w.start().tick();
    expect(told(w)).toEqual(["jonas: Noch offen: Petra Keller"]);
    expect(w.asked.every((ask) => ask.startsWith("jonas "))).toBe(true);
  });

  it("achtet auf „Benachrichtigungen aus“ für dieses Postfach", async () => {
    const w = await running({ mails: [mail("m1", BEFORE)], off: { anna: ["info"] } });
    await w.start().tick();
    expect(told(w)).toEqual(["jonas: Noch offen: Petra Keller"]);
  });

  it("holt nach, was offen blieb, weil niemand angemeldet war oder Stalwart nicht antwortete", async () => {
    const w = await running({ mails: [mail("m1", BEFORE)], people: { jonas: "signedOut" } });
    await w.start().tick();
    w.state.people = { jonas: "member" };
    w.state.broken = true;
    await w.start().tick();
    expect(w.sent).toEqual([]);
    w.state.broken = false;
    await w.start().tick();
    expect(w.sent).toHaveLength(1);
  });

  it("fragt ohne Frist nichts, auch nicht am Wochenende ein zweites Mal", async () => {
    const off = world({ deadlines: {}, mails: [mail("m1", BEFORE)] });
    await off.start().tick();
    expect(off.asked).toEqual([]);
    const w = world({ mails: [] });
    w.state.now = new Date("2026-12-12T10:00:00Z");
    await w.start().tick();
    const asked = w.asked.length;
    w.state.now = new Date("2026-12-13T18:00:00Z");
    await w.start().tick();
    expect(w.asked).toHaveLength(asked);
  });

  it("sagt nach einer längeren Frist nichts doppelt und nach einer kürzeren nur das Neue", async () => {
    const w = world({ mails: [mail("m1", "2026-12-04T09:00:00.000Z"), mail("m2", BEFORE)] });
    w.state.deadlines = { info: 2 };
    await w.start().tick();
    expect(w.sent.map(({ notice }) => notice.url)).toEqual(["/mail/info/inbox?email=m1"]);
    w.state.deadlines = { info: 3 };
    await w.start().tick();
    w.state.deadlines = {};
    await w.start().tick();
    w.state.deadlines = { info: 1 };
    await w.start().tick();
    expect(w.sent.map(({ notice }) => notice.url)).toEqual([
      "/mail/info/inbox?email=m1",
      "/mail/info/inbox?email=m2",
    ]);
  });

  it("meldet nach einem Abbruch lieber einmal zu wenig als doppelt", async () => {
    const warned = vi.spyOn(console, "warn").mockImplementation(() => {});
    const w = await running({ mails: [mail("m1", BEFORE)] });
    w.state.pushFails = true;
    await w.start().tick();
    w.state.pushFails = false;
    await w.start().tick();
    expect(w.sent).toEqual([]);
    warned.mockRestore();
  });

  it("meldet nichts doppelt, wenn ein Durchgang länger dauert als der Takt", async () => {
    const w = await running({ mails: [mail("m1", BEFORE)] });
    const reminder = w.start();
    await Promise.all([reminder.tick(), reminder.tick()]);
    expect(w.sent).toHaveLength(1);
  });

  it("sucht nur offene Mails im Posteingang, die neuesten zuerst", async () => {
    const w = await running({});
    await w.start().tick();
    expect(w.queries).toMatchObject([
      {
        filter: {
          operator: "AND",
          conditions: expect.arrayContaining([
            { inMailbox: "in" },
            { notKeyword: "$answered" },
            ...assignmentConditions("open", ""),
          ]),
        },
        sort: [{ property: "receivedAt", isAscending: false }],
      },
    ]);
  });

  describe("bei vielen Postfächern und Personen", () => {
    const many = Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`box${i}`, 1 as const]));
    const people = Object.fromEntries(
      Array.from({ length: 30 }, (_, i) => [`p${i}`, "none" as const]),
    );

    it("fragt jede Anmeldung je Durchgang höchstens einmal", async () => {
      const w = world({ deadlines: many, people });
      await w.start().tick();
      expect(w.signedIn).toHaveLength(30);
    });

    it("fragt danach nur die Anmeldung, mit der es beim letzten Mal ging", async () => {
      const w = await running({ people: { ...people, jonas: "member" } });
      const reminder = w.start();
      await reminder.tick();
      w.signedIn.length = 0;
      w.state.now = new Date(NOW.getTime() + 300_000);
      await reminder.tick();
      expect(w.signedIn).toEqual(["jonas"]);
    });

    it("füllt das Protokoll nicht, solange Stalwart nicht antwortet, und holt es danach nach", async () => {
      const warned = vi.spyOn(console, "warn").mockImplementation(() => {});
      const w = await running({ mails: [mail("m1", BEFORE)], deadlines: { ...many, info: 1 } });
      w.state.down = true;
      const reminder = w.start();
      await reminder.tick();
      expect(w.signedIn).toHaveLength(2);
      expect(warned).not.toHaveBeenCalled();
      w.state.down = false;
      await reminder.tick();
      expect(told(w)).toEqual([
        "anna: Noch offen: Petra Keller",
        "jonas: Noch offen: Petra Keller",
      ]);
      warned.mockRestore();
    });
  });
});
