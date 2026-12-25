// @vitest-environment node
/**
 * Geplante Mails, deren Unterhaltung Stalwart nach dem Planen mit einer anderen zusammengelegt hat
 * (#726): Die Mail hat eine neue Kennung, Kontext und der Versand kennen die alte.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { copyMark } from "../../src/lib/copy-mark";
import { lastingId } from "../../src/lib/mail-id";
import type { UserJmap } from "../external/user-jmap";
import { memoryScheduledStore } from "./memory-store";
import { createScheduledMover } from "./mover";

// biome-ignore lint/suspicious/noExplicitAny: Attrappe, die Argumente sind je Aufruf andere
type Args = Record<string, any>;
type Mail = { id: string; mailboxIds: Record<string, true>; keywords: Record<string, true> };
type Status = "pending" | "final" | "canceled";

const NOW = new Date("2026-12-24T10:00:00Z");
/** Länger her als die Frist, nach der eine Zeit ohne Mail in „Geplant“ verfällt. */
const LONG_AGO = "2026-12-24T09:00:00.000Z";
// Dieselbe Mail vor und nach dem Zusammenlegen, wie am echten Stalwart 1.3.2 gesehen.
const [OLD, NEW] = ["caaaaaar", "buaaaaar"];

const inFolder = (id: string, folder = "scheduled", keywords = {}): Mail => ({
  id,
  mailboxIds: { [folder]: true },
  keywords,
});

/**
 * Kleiner Stalwart 1.3.2: Email/get und Email/set kennen nur die jetzige Kennung
 * (`email_by_jmap_id`, crates/email/src/cache/email.rs), die Suche nach dem Versand vergleicht nur
 * den Teil, der bleibt (crates/jmap/src/submission/query.rs). Email/query antwortet mit höchstens
 * `maxResults` Mails und mit einem Fehler, wenn der Anker fehlt (crates/jmap/src/api/query.rs).
 */
const stalwart = (
  accounts: Record<string, Mail[]>,
  submissions: { accountId: string; emailId: string; status: Status }[],
  { maxResults = 5000 } = {},
) => {
  const broken = new Set<string>();
  const updated: string[] = [];
  const answer = (name: string, args: Args, before: Args | undefined): Args | undefined => {
    const mails = accounts[args.accountId] ?? [];
    if (broken.has(name)) return undefined;
    if (name === "Mailbox/query") return { ids: [args.filter.role] };
    if (name === "EmailSubmission/query") {
      const wanted = args.filter.emailIds.map(lastingId);
      const found = submissions.filter(
        ({ accountId, emailId, status }) =>
          accountId === args.accountId &&
          status === args.filter.undoStatus &&
          wanted.includes(lastingId(emailId)),
      );
      return { ids: found.map(({ emailId }) => emailId) };
    }
    if (name === "Email/query") {
      const inside = mails.filter(({ mailboxIds }) => mailboxIds[args.filter.inMailbox]);
      const at = args.anchor ? inside.findIndex(({ id }) => id === args.anchor) : 0;
      if (at < 0) return undefined;
      const start = at + (args.anchorOffset ?? 0);
      const isCapped = args.limit === undefined || args.limit > maxResults;
      const size = isCapped ? maxResults : args.limit;
      const ids = inside.slice(start, start + size).map(({ id }) => id);
      return { ids, ...(isCapped && { limit: maxResults }) };
    }
    if (name === "Email/get") {
      const ids: string[] = args.ids ?? before?.ids ?? [];
      return { list: mails.filter(({ id }) => ids.includes(id)) };
    }
    for (const [id, patch] of Object.entries<Args>(args.update)) {
      const mail = mails.find((one) => one.id === id);
      if (!mail) return { notUpdated: { [id]: { type: "notFound", description: "notFound" } } };
      updated.push(`${args.accountId}/${id}`);
      for (const [path, value] of Object.entries(patch)) {
        const [field, key] = path.split("/") as ["mailboxIds" | "keywords", string];
        if (value) mail[field][key] = true;
        else delete mail[field][key];
      }
    }
    return { updated: {} };
  };
  const call = (async (calls: [string, Args, string][]) => {
    const answers: (Args | undefined)[] = [];
    for (const [name, args] of calls) answers.push(answer(name, args, answers.at(-1)));
    return answers;
  }) as unknown as UserJmap["call"];
  const foldersOf = (accountId: string) =>
    Object.fromEntries(accounts[accountId]!.map((m) => [m.id, Object.keys(m.mailboxIds)]));
  return { call, broken, updated, foldersOf };
};

const planned = async (
  server: ReturnType<typeof stalwart>,
  mails = [{ accountId: "info", emailId: OLD }],
  sendAt = LONG_AGO,
) => {
  const store = memoryScheduledStore();
  for (const mail of mails) await store.put({ ...mail, sendAt }, "u-jonas");
  const { tick } = createScheduledMover({
    store,
    sessionsFor: async () => [{ sessionId: "jonas", userId: "u-jonas" }],
    jmapFor: async () => ({ call: server.call }),
    now: () => NOW,
  });
  return { tick, left: async () => (await store.due(NOW)).map(({ emailId }) => emailId) };
};

const submission = (status: Status, emailId = OLD) => ({ accountId: "info", emailId, status });

afterEach(() => vi.restoreAllMocks());

describe("nach dem Zusammenlegen ihrer Unterhaltung", () => {
  it("kommt eine verschickte Mail nach Gesendet, und ihre Zeit ist erledigt", async () => {
    const server = stalwart({ info: [inFolder(NEW)] }, [submission("final")]);
    const { tick, left } = await planned(server);
    await tick();
    expect(server.foldersOf("info")).toEqual({ [NEW]: ["sent"] });
    expect(await left()).toEqual([]);
  });

  it("wird eine gestoppte zum Entwurf", async () => {
    const mail = inFolder(NEW);
    const server = stalwart({ info: [mail] }, [submission("canceled")]);
    await (await planned(server)).tick();
    expect(server.foldersOf("info")).toEqual({ [NEW]: ["drafts"] });
    expect(mail.keywords).toEqual({ $draft: true });
  });

  it("kommt die eigene Kopie einer gestoppten in den Papierkorb", async () => {
    const copy = inFolder(NEW, "scheduled", { [copyMark("info", "daaaaaab")]: true });
    const server = stalwart({ jonas: [copy], info: [] }, [submission("canceled", "daaaaaab")]);
    await (await planned(server, [{ accountId: "jonas", emailId: OLD }])).tick();
    expect(server.foldersOf("jonas")).toEqual({ [NEW]: ["trash"] });
  });

  it("bleibt sie gemerkt, solange Stalwart den Versand wiederholt", async () => {
    const server = stalwart({ info: [inFolder(NEW)] }, [submission("pending")]);
    const { tick, left } = await planned(server);
    await tick();
    expect(server.foldersOf("info")).toEqual({ [NEW]: ["scheduled"] });
    expect(await left()).toEqual([OLD]);
  });

  it("bleibt eine von Hand verschobene, wo sie ist", async () => {
    const server = stalwart({ info: [inFolder(NEW, "archive")] }, [submission("final")]);
    const { tick, left } = await planned(server);
    await tick();
    expect(server.updated).toEqual([]);
    expect(await left()).toEqual([]);
  });

  it("findet sie auch hinter vielen anderen, ohne eine davon anzufassen", async () => {
    const others = [..."bcdefghijklmnopqrstuvwxyz"].flatMap((a) =>
      [..."bcdefghijk"].map((b) => inFolder(`daaaaa${a}${b}`)),
    );
    for (const maxResults of [7, 5000]) {
      const mails = [...others.map(({ id }) => inFolder(id)), inFolder(NEW)];
      const server = stalwart({ info: mails }, [submission("final")], { maxResults });
      await (await planned(server)).tick();
      expect(server.updated).toEqual([`info/${NEW}`]);
    }
  });
});

describe("eine andere Mail wird nie verschoben", () => {
  it("weder eine aus derselben Unterhaltung noch die mit derselben Nummer im anderen Konto", async () => {
    const server = stalwart(
      { info: [inFolder("buaaaaas"), inFolder("caaaaaaq")], jonas: [inFolder(NEW)] },
      [submission("final")],
    );
    const { tick, left } = await planned(server);
    await tick();
    expect(server.updated).toEqual([]);
    expect(await left()).toEqual([]);
  });

  it("vergleicht die Kennung eines anderen Servers nur als Ganzes", async () => {
    const server = stalwart({ info: [inFolder("Mbuaaaaar")] }, [submission("final", "Mcaaaaaar")]);
    await (await planned(server, [{ accountId: "info", emailId: "Mcaaaaaar" }])).tick();
    expect(server.updated).toEqual([]);
  });
});

describe("bei Fehlern des Servers wird nichts vergessen", () => {
  it("weder wenn die Suche in „Geplant“ scheitert, noch das Lesen oder Verschieben", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    for (const method of ["Email/query", "Email/get", "Email/set"]) {
      const server = stalwart({ info: [inFolder(NEW)] }, [submission("final")]);
      const { tick, left } = await planned(server);
      server.broken.add(method);
      await tick();
      expect(await left()).toEqual([OLD]);
      server.broken.clear();
      await tick();
      expect(server.foldersOf("info")).toEqual({ [NEW]: ["sent"] });
      expect(await left()).toEqual([]);
    }
  });
});
