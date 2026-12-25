import { afterEach, describe, expect, it, vi } from "vitest";
import { type Importer, INLINE_LIMIT, type MailToImport } from "./importer";
import type { Graph } from "./m365/graph";
import { createSyncRunner } from "./sync-runner";
import type { Sync, Syncs } from "./syncs";

type Mail = { uid: number; messageId: string | null; size?: number };

/** Das Postfach beim alten Anbieter; `failAt`: die so vielte Anfrage nach Mails scheitert. */
const provider = vi.hoisted(() => ({
  mails: {} as Record<string, Mail[]>,
  asked: 0,
  failAt: Number.POSITIVE_INFINITY,
}));
afterEach(() => {
  Object.assign(provider, { mails: {}, asked: 0, failAt: Number.POSITIVE_INFINITY });
});

vi.mock("./imap-source", async (original) => ({
  ...(await original<typeof import("./imap-source")>()),
  openImap: async () => ({
    ok: true,
    value: {
      folders: async () =>
        Object.keys(provider.mails).map((path) => ({ path, delimiter: "/", flags: [] })),
      newUids: async (path: string, after: number) => ({
        uidValidity: "1",
        uids: provider.mails[path]!.map((mail) => mail.uid).filter((uid) => uid > after),
      }),
      heads: async (path: string, uids: number[]) =>
        provider.mails[path]!.filter((mail) => uids.includes(mail.uid)).map((mail) => ({
          size: 10,
          ...mail,
          flags: new Set<string>(),
          internalDate: null,
        })),
      sources: async (path: string, uids: number[]) => {
        provider.asked += 1;
        if (provider.asked === provider.failAt) throw new Error("Verbindung getrennt");
        return new Map(
          uids.map((uid) => {
            const mail = provider.mails[path]!.find((m) => m.uid === uid)!;
            return [uid, new TextEncoder().encode(mail.messageId ?? "")];
          }),
        );
      },
      close: async () => {},
    },
  }),
}));

const BOX = { id: "box", name: "Kunden", parentId: null, role: null };

/** Ein Umzug, dessen Stand wie in SQLite als JSON liegt, und jeder Stand, der gespeichert wurde. */
const moveOf = (patch: Partial<Sync>) => {
  const start = { id: "s", accountId: "a", login: "anna", secret: "pw", status: "active" };
  const row = { json: JSON.stringify({ ...start, state: {}, counts: zero, ...patch }) };
  const read = () => JSON.parse(row.json) as Sync;
  const saved: Partial<Sync>[] = [];
  const syncs = {
    get: async () => read(),
    update: async (_id: string, change: Partial<Sync>) => {
      saved.push(structuredClone(change));
      row.json = JSON.stringify({ ...read(), ...change });
    },
  } as unknown as Syncs;
  return { syncs, saved, read };
};
const zero = { imported: 0, added: 0, failed: 0 };

const runnerOf = (syncs: Syncs, importer: Importer, graph?: Graph) =>
  createSyncRunner({
    syncs,
    importer,
    sealer: { seal: async (text) => text, open: async (text) => text },
    ...(graph ? { microsoft: async () => graph } : {}),
  });

describe("the counts of an IMAP move", () => {
  /** Stalwart behält, was es angenommen hat; `deferred` nennt zurückgestellte Mails. */
  const account = (deferred: (id: string) => boolean = () => false) => {
    const stored = new Map<string, string>();
    const importer = {
      knownMessageIds: async () => new Map(stored),
      folders: async () => [BOX],
      addToFolders: async () => undefined,
      importMails: async (_account: string, mails: MailToImport[]) => {
        const names = mails.map((mail) => new TextDecoder().decode(mail.raw));
        const ids = names.map((name) => (deferred(name) ? null : `e-${name}`));
        names.forEach((name, i) => {
          if (ids[i]) stored.set(name, ids[i]);
        });
        return {
          imported: ids.filter(Boolean).length,
          failed: [],
          ids,
          deferred: ids.flatMap((id, i) => (id ? [] : [i])),
        };
      },
    } as unknown as Importer;
    return importer;
  };
  const mails = (count: number, from = 1): Mail[] =>
    Array.from({ length: count }, (_, i) => ({ uid: from + i, messageId: `${from + i}@x` }));

  it("move on after every page while the run goes on, over all folders", async () => {
    provider.mails = { Kunden: mails(230), Privat: mails(3, 229) };
    const { syncs, saved } = moveOf({ counts: { imported: 5, added: 1, failed: 2 } });
    await runnerOf(syncs, { ...account(), createFolder: async () => "neu" }).enqueue("s");
    expect(saved.flatMap((patch) => (patch.counts && !patch.status ? [patch.counts] : []))).toEqual(
      [
        { imported: 205, added: 1, failed: 2 },
        { imported: 235, added: 1, failed: 2 },
        { imported: 236, added: 3, failed: 2 },
      ],
    );
  });

  it("count every mail once when a run breaks off within a page and the next goes on", async () => {
    // Zwei Stapel (25 und 5); der zweite kommt im ersten Lauf nicht an. Mail 31 ist zu groß.
    provider.mails = { Kunden: [...mails(30), { uid: 31, messageId: "gross@x", size: 1e12 }] };
    provider.failAt = 2;
    const { syncs, read } = moveOf({});
    const runner = runnerOf(syncs, account());
    await runner.enqueue("s");
    // Gespeichert ist, was vor dem gescheiterten Stapel liegt.
    expect(read()).toMatchObject({ status: "active", lastError: "Verbindung getrennt" });
    expect(read().state).toEqual({ Kunden: { uidValidity: "1", lastUid: 25 } });
    expect(read().counts).toEqual({ imported: 25, added: 0, failed: 0 });
    await runner.enqueue("s");
    expect(read().state).toEqual({ Kunden: { uidValidity: "1", lastUid: 31 } });
    expect(read().counts).toEqual({ imported: 30, added: 0, failed: 1 });
  });

  it("keep the pages and batches taken before a run breaks off", async () => {
    provider.mails = { Kunden: mails(230) };
    provider.failAt = 10; // Seite 1: acht Stapel; Seite 2: der zweite Stapel
    const { syncs, read } = moveOf({});
    const runner = runnerOf(syncs, account());
    await runner.enqueue("s");
    expect(read().state).toEqual({ Kunden: { uidValidity: "1", lastUid: 225 } });
    expect(read().counts).toEqual({ imported: 225, added: 0, failed: 0 });
    await runner.enqueue("s");
    expect(read().counts).toEqual({ imported: 230, added: 0, failed: 0 });
  });

  it("count a mail Stalwart took after the first one it put off once", async () => {
    provider.mails = { Kunden: mails(3) };
    const quota = { full: true };
    const { syncs, read } = moveOf({});
    const runner = runnerOf(
      syncs,
      account((name) => quota.full && name === "2@x"),
    );
    await runner.enqueue("s");
    expect(read().state).toEqual({ Kunden: { uidValidity: "1", lastUid: 1 } });
    quota.full = false;
    await runner.enqueue("s");
    // Mail 3 liegt seit dem ersten Lauf im Konto.
    expect(read().counts).toEqual({ imported: 2, added: 1, failed: 0 });
  });
});

describe("Kategorien, die nicht mehr hineinpassten", () => {
  /** Jeder Stapel lässt eine mit eigenem Namen aus und „Alt“, mal groß, mal klein geschrieben. */
  const leavingOut = () => {
    // let: zählt die Stapel
    let batch = 0;
    return {
      knownMessageIds: async () => new Map(),
      folders: async () => [BOX],
      addToFolders: async () => undefined,
      importMails: async (_account: string, given: MailToImport[]) => {
        batch += 1;
        return {
          imported: given.length,
          failed: [],
          ids: given.map((_, i) => `e${batch}-${i}`),
          deferred: [],
          categoriesLeftOut: [batch % 2 ? "Alt" : "ALT", `Stapel ${batch}`],
        };
      },
    } as unknown as Importer;
  };

  it("stehen je einmal im Stand des Umzugs, auch wenn der Lauf abbricht", async () => {
    provider.mails = {
      Kunden: Array.from({ length: 60 }, (_, i) => ({ uid: i + 1, messageId: `${i}@x` })),
    };
    provider.failAt = 3;
    const { syncs, read } = moveOf({});
    const runner = runnerOf(syncs, leavingOut());
    await runner.enqueue("s");
    expect(read().counts).toEqual({
      ...zero,
      imported: 50,
      categoriesLeftOut: ["Alt", "Stapel 1", "Stapel 2"],
    });
    await runner.enqueue("s");
    expect(read().counts).toEqual({
      ...zero,
      imported: 60,
      categoriesLeftOut: ["Alt", "Stapel 1", "Stapel 2", "Stapel 3"],
    });
  });

  it("nennt auch der Umzug von Microsoft 365", async () => {
    const graph = {
      get: async () => {
        throw new Error("404");
      },
      all: async (url: string) => {
        if (url.includes("/mailFolders?")) return { items: [{ id: "f", displayName: "Kunden" }] };
        return url.includes("/messages/delta") ? { items: [{ id: "m1" }] } : { items: [] };
      },
      mime: async () => new Uint8Array(1),
    } as unknown as Graph;
    const { syncs, read } = moveOf({ provider: "m365" });
    await runnerOf(syncs, leavingOut(), graph).enqueue("s");
    expect(read().counts).toMatchObject({ imported: 1, categoriesLeftOut: ["Alt", "Stapel 1"] });
  });
});

describe("the counts of a move from Microsoft 365", () => {
  type Message = { id: string; internetMessageId?: string; large?: boolean };
  const graphOf = (messages: Message[], contacts = 0, events = 0, broken = { id: "" }) =>
    ({
      get: async () => {
        throw new Error("404");
      },
      all: async (url: string) => {
        if (url.includes("/mailFolders?")) return { items: [{ id: "f", displayName: "Kunden" }] };
        if (url.includes("/messages/delta"))
          return { items: messages, deltaLink: "https://graph.test/delta-2" };
        if (url.includes("/contacts"))
          return {
            items: Array.from({ length: contacts }, (_, n) => ({ displayName: `Kontakt ${n}` })),
          };
        if (url.includes("/events"))
          return {
            items: Array.from({ length: events }, (_, n) => ({
              iCalUId: `u${n}`,
              subject: `Termin ${n}`,
              start: { dateTime: "2026-03-04T09:00:00.0000000", timeZone: "UTC" },
              end: { dateTime: "2026-03-04T10:00:00.0000000", timeZone: "UTC" },
            })),
          };
        return { items: [] };
      },
      mime: async (_user: string, id: string) => {
        if (id === broken.id) throw new Error("Graph antwortet nicht");
        const large = messages.find((message) => message.id === id)?.large;
        const text = new TextEncoder().encode(id);
        if (!large) return text;
        const raw = new Uint8Array(INLINE_LIMIT + 1);
        raw.set(text);
        return raw;
      },
    }) as unknown as Graph;

  /** Stalwart mit Kontakten und Terminen; `broken.at` nennt den Stapel, bei dem es ausfällt. */
  const account = (broken: { at: string }) => {
    const mails = new Map<string, string>();
    const cards: Record<string, unknown>[] = [];
    const uids = new Set<string>();
    const importer = {
      knownMessageIds: async () => new Map(mails),
      folders: async () => [BOX],
      importMails: async (_account: string, given: MailToImport[]) => {
        const ids = given.map((mail) => new TextDecoder().decode(mail.raw).replace(/\0+$/, ""));
        for (const id of ids) if (!id.startsWith("ohne")) mails.set(`${id}@x`, id);
        return { imported: given.length, failed: [], ids, deferred: [] };
      },
      contacts: {
        known: async () => [...cards],
        defaultBook: async () => "buch",
        create: async (_account: string, page: Record<string, unknown>[]) => {
          if (broken.at === `contacts ${Math.floor(cards.length / 500)}`) throw new Error("weg");
          cards.push(...page);
          return { imported: page.length, failed: [] };
        },
      },
      events: {
        knownUids: async () => new Set(uids),
        defaultCalendar: async () => "kalender",
        create: async (_account: string, page: Record<string, unknown>[]) => {
          if (broken.at === `events ${Math.floor(uids.size / 500)}`) throw new Error("weg");
          for (const event of page) uids.add(event.uid as string);
          return { imported: page.length, failed: [] };
        },
      },
    } as unknown as Importer;
    return importer;
  };

  it.each(["contacts 1", "events 0", "events 1"])(
    "count contacts and appointments once when Stalwart fails at %s",
    async (at) => {
      const broken = { at };
      const { syncs, read } = moveOf({ provider: "m365" });
      const runner = runnerOf(syncs, account(broken), graphOf([], 600, 700));
      await runner.enqueue("s");
      expect(read().lastError).toBe("weg");
      broken.at = "";
      await runner.enqueue("s");
      expect(read().counts).toEqual({ ...zero, contacts: 600, events: 700 });
      await runner.enqueue("s");
      expect(read().counts).toEqual({ ...zero, contacts: 600, events: 700 });
    },
  );

  it("count a mail once when the run breaks off before the folder is saved", async () => {
    const broken = { id: "m2" };
    const messages = [
      { id: "m1", internetMessageId: "<m1@x>", large: true },
      { id: "ohne", large: true }, // ohne Message-ID: kommt im zweiten Lauf noch einmal
      { id: "m2", internetMessageId: "<m2@x>" },
    ];
    const { syncs, read } = moveOf({ provider: "m365" });
    const runner = runnerOf(syncs, account({ at: "" }), graphOf(messages, 0, 0, broken));
    await runner.enqueue("s");
    expect(read()).toMatchObject({ lastError: "Graph antwortet nicht", state: {} });
    // m1 liegt im Konto und wird beim nächsten Mal übersprungen: Sie zählt sofort.
    expect(read().counts).toMatchObject({ imported: 1 });
    broken.id = "";
    await runner.enqueue("s");
    expect(read().counts).toMatchObject({ imported: 3, added: 0, failed: 0 });
  });

  it("count a refused mail without Message-ID as failed once, not as one imported less", async () => {
    const broken = { id: "m2" };
    const messages = [
      { id: "abgelehnt", large: true },
      { id: "m2", internetMessageId: "<m2@x>" },
    ];
    const { syncs, read } = moveOf({ provider: "m365" });
    const importer = account({ at: "" });
    const refusing = {
      ...importer,
      importMails: async (id: string, given: MailToImport[]) =>
        new TextDecoder().decode(given[0]!.raw.subarray(0, 9)) === "abgelehnt"
          ? { imported: 0, failed: ["invalidEmail"], ids: [null], deferred: [] }
          : importer.importMails(id, given),
    } as Importer;
    const runner = runnerOf(syncs, refusing, graphOf(messages, 0, 0, broken));
    await runner.enqueue("s");
    expect(read().lastError).toBe("Graph antwortet nicht");
    expect(read().counts).toEqual(zero);
    broken.id = "";
    await runner.enqueue("s");
    expect(read().counts).toMatchObject({ imported: 1, added: 0, failed: 1 });
  });
});
