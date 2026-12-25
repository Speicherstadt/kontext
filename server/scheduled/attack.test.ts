// @vitest-environment node
/**
 * Angriffe auf „Geplant“ (#699): ein Schlüsselwort von jemandem, der nur lesen darf, Zeiten aus
 * einem fremden Postfach und erfundene Zeiten, die den Takt aufhalten.
 */
import { describe, expect, it, vi } from "vitest";
import type { JmapClient } from "../../src/jmap/client";
import { stopSending } from "../../src/jmap/scheduled";
import { copyMark } from "../../src/lib/copy-mark";
import { deputyRights } from "../../src/lib/deputy";
import { accountRights } from "../account-rights";
import type { UserJmap } from "../external/user-jmap";
import type { SessionInfo } from "../session-info";
import { memoryScheduledStore } from "./memory-store";
import { createScheduledMover } from "./mover";
import { createScheduledRoutes } from "./routes";

// biome-ignore lint/suspicious/noExplicitAny: Attrappe, die Argumente sind je Aufruf andere
type Args = Record<string, any>;
type Status = "pending" | "final" | "canceled";
type Mail = { mailboxIds: Record<string, boolean>; keywords: Record<string, boolean> };
type Right = "member" | "read" | undefined;

/** Kleiner Stalwart: Mails und Versände je Konto; Rechte je Person wie in Stalwart 1.3.1. */
const world = (rights: Record<string, Record<string, Right>>) => {
  const mails = new Map<string, Mail>();
  const submissions: { accountId: string; emailId: string; status: Status }[] = [];
  const callAs = (who: string) =>
    (async (calls: [string, Args, string][]) =>
      calls.map(([name, args]) => {
        const right = rights[who]?.[args.accountId];
        if (!right) return undefined;
        if (name === "Mailbox/query") return { ids: [args.filter.role] };
        if (name === "Email/get")
          return {
            list: args.ids.flatMap((id: string) => mails.get(`${args.accountId}/${id}`) ?? []),
          };
        if (name === "EmailSubmission/query")
          return right === "member"
            ? {
                ids: submissions
                  .filter(
                    (s) =>
                      s.accountId === args.accountId &&
                      args.filter.emailIds.includes(s.emailId) &&
                      (!args.filter.undoStatus || s.status === args.filter.undoStatus),
                  )
                  .map((s) => `${s.accountId}-${s.emailId}`),
              }
            : undefined;
        // Email/set: „Lesen“ (src/lib/deputy.ts) darf nur Schlüsselwörter setzen.
        for (const id of args.destroy ?? []) {
          if (right !== "member") return { notDestroyed: { [id]: { description: "forbidden" } } };
          mails.delete(`${args.accountId}/${id}`);
        }
        for (const [id, patch] of Object.entries<Record<string, true | null>>(args.update ?? {})) {
          const keywordsOnly = Object.keys(patch).every((key) => key.startsWith("keywords/"));
          const allowed =
            right === "member" || (keywordsOnly && deputyRights("mailbox", "read").maySetKeywords);
          if (!allowed) return { notUpdated: { [id]: { description: "forbidden" } } };
          const mail = mails.get(`${args.accountId}/${id}`)!;
          for (const [path, value] of Object.entries(patch)) {
            const [field, key] = path.split("/") as ["mailboxIds" | "keywords", string];
            if (value) mail[field][key] = true;
            else delete mail[field][key];
          }
        }
        return {};
      })) as unknown as UserJmap["call"];
  return { mails, submissions, callAs };
};

const NOW = new Date("2026-12-24T10:00:00Z");
const sendAt = "2026-12-24T09:59:00.000Z";

/** Jonas hat m1 aus seinem Postfach geplant; Sandra vertritt mit „Lesen“ und setzt `mark`. */
const planted = async (mark: string, status: Status) => {
  const stalwart = world({
    jonas: { jonas: "member", info: "member" },
    sandra: { jonas: "read", info: "member", sandra: "member" },
  });
  stalwart.mails.set("jonas/m1", { mailboxIds: { scheduled: true }, keywords: { $seen: true } });
  stalwart.submissions.push({ accountId: "jonas", emailId: "m1", status });
  // Sandras eigener, von ihr gestoppter Versand in info@.
  stalwart.submissions.push({ accountId: "info", emailId: "x9", status: "canceled" });
  const store = memoryScheduledStore();
  await store.put({ accountId: "jonas", emailId: "m1", sendAt }, "u-jonas");

  const sandra = stalwart.callAs("sandra");
  const [refused] = await sandra<{ notDestroyed?: object }>([
    ["Email/set", { accountId: "jonas", destroy: ["m1"] }, "d"],
  ]);
  expect(refused?.notDestroyed).toBeDefined(); // selbst löschen darf sie nicht
  const [set] = await sandra<{ notUpdated?: object }>([
    ["Email/set", { accountId: "jonas", update: { m1: { [`keywords/${mark}`]: true } } }, "k"],
  ]);
  expect(set?.notUpdated).toBeUndefined();

  await createScheduledMover({
    store,
    sessionsFor: async () => [{ sessionId: "jonas", userId: "u-jonas" }],
    jmapFor: async (id) => ({ call: stalwart.callAs(id) }),
    now: () => NOW,
  }).tick();
  return stalwart.mails.get("jonas/m1");
};

describe("Angriff: das Schlüsselwort der Kopie von einer Vertretung mit „Lesen“", () => {
  it("löscht keine verschickte Mail endgültig", async () => {
    const mail = await planted(copyMark("info", "x9"), "final");
    expect(mail?.mailboxIds).toEqual({ sent: true });
  });

  it("zeigt eine Mail, die Stalwart noch hält, nicht als gesendet", async () => {
    const mail = await planted(copyMark("fremd", "y"), "pending");
    expect(mail?.mailboxIds).toEqual({ scheduled: true });
  });

  it("hindert Jonas nicht, den Versand durch Löschen zu stoppen", async () => {
    const canceled: string[] = [];
    const client = {
      call: async (name: string) => {
        if (name === "Email/get")
          return { list: [{ keywords: { [copyMark("fremd", "y")]: true } }] };
        if (name === "EmailSubmission/query") return { ids: ["s1"] };
        if (name === "EmailSubmission/get")
          return { list: [{ id: "s1", emailId: "m1", undoStatus: "pending" }] };
        return {};
      },
      request: async (calls: [string, Args, string][]) => {
        canceled.push(...Object.keys(calls[0]![1].update));
        return [["EmailSubmission/set", {}, "c"]];
      },
    } as unknown as JmapClient;
    await stopSending(client, "jonas", ["m1"]).catch(() => undefined);
    expect(canceled).toEqual(["s1"]);
  });
});

const routesFor = (info: SessionInfo, store = memoryScheduledStore(), now = NOW) =>
  createScheduledRoutes({
    store,
    infoOf: async () => info,
    userOf: async () => "u-max",
    now: () => now,
  });

describe("Angriff: Sendezeiten aus einem fremden Postfach", () => {
  it("nennt sie nicht, wem nur ein einzelner Ordner freigegeben ist", async () => {
    const store = memoryScheduledStore();
    await store.put(
      { accountId: "jonas", emailId: "m1", sendAt: "2026-12-28T07:00:00.000Z" },
      "u-jonas",
    );
    // Max sieht von Jonas nur „Projekt“; „Gesendet“ und „Geplant“ sind ihm nicht freigegeben.
    const accounts = await accountRights({ jonas: { isPersonal: false } }, async () => ({
      jonas: [{ role: null, myRights: { mayAddItems: false } }],
    }));
    const app = routesFor({ sessionId: "max", name: "Max", accounts }, store);
    const answer = await (await app.request("/?accountId=jonas")).json();
    expect(answer).toEqual({ scheduled: [] });
  });
});

describe("Angriff: erfundene Zeiten halten den Takt für alle auf", () => {
  it("bringt Jonas' Mail trotz vieler fremder Zeiten bald nach Gesendet", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const store = memoryScheduledStore();
    const max: SessionInfo = {
      sessionId: "max",
      name: "Max",
      accounts: [{ id: "max", isPersonal: true, isReadOnly: false }],
    };
    const app = routesFor(max, store, new Date("2026-12-24T09:00:00Z"));
    for (const n of Array.from({ length: 2000 }, (_, index) => index)) {
      const { status } = await app.request("/", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          accountId: "max",
          emailId: `x${n}`,
          sendAt: "2026-12-24T09:01:00Z",
        }),
      });
      if (status !== 200) break;
    }
    // Danach meldet Max sich ab: Niemand sonst sieht sein Postfach, die Zeiten bleiben fällig.
    const people = ["jonas", ...Array.from({ length: 9 }, (_, index) => `p${index}`)];
    const stalwart = world(
      Object.fromEntries(people.map((id) => [id, { [id]: "member" as const }])),
    );
    stalwart.mails.set("jonas/m1", { mailboxIds: { scheduled: true }, keywords: {} });
    stalwart.submissions.push({ accountId: "jonas", emailId: "m1", status: "final" });
    await store.put({ accountId: "jonas", emailId: "m1", sendAt }, "u-jonas");
    let requests = 0;
    let untilJonas = 0;
    const mover = createScheduledMover({
      store,
      sessionsFor: async () => people.map((sessionId) => ({ sessionId, userId: `u-${sessionId}` })),
      jmapFor: async (id) => {
        requests += 1;
        return { call: stalwart.callAs(id) };
      },
      now: () => NOW,
    });
    await mover.tick();
    // Der zweite Takt, eine Stunde später, beginnt wieder mit allen fremden Zeiten.
    stalwart.mails.set("jonas/m1", { mailboxIds: { scheduled: true }, keywords: {} });
    await store.put({ accountId: "jonas", emailId: "m1", sendAt }, "u-jonas");
    const remove = store.remove;
    store.remove = async (mail) => {
      if (mail.accountId === "jonas") untilJonas = requests;
      await remove(mail);
    };
    requests = 0;
    await mover.tick();
    expect(untilJonas).toBeGreaterThan(0);
    expect(untilJonas).toBeLessThan(500);
  });
});
