import { describe, expect, it } from "vitest";
import { createImporter, INLINE_LIMIT, type MailToImport } from "./importer";

type Call = [string, Record<string, unknown>, string];

const mail = (text: string): MailToImport => ({
  raw: new TextEncoder().encode(text),
  mailboxId: "inbox",
  keywords: {},
  receivedAt: null,
});

describe("importMails", () => {
  it("imports what Stalwart took and defers the rest when its upload quota is used up", async () => {
    const calls: Call[][] = [];
    const request = async (methodCalls: Call[]): Promise<Call[]> => {
      calls.push(methodCalls);
      const [[method, args]] = methodCalls as [Call];
      if (method === "Blob/upload")
        return [
          [
            method,
            {
              created: { b0: { id: "blob-0" } },
              notCreated: { b1: { type: "overQuota" }, b2: { type: "overQuota" } },
            },
            "u",
          ],
        ];
      const emails = args.emails as Record<string, { blobId: string }>;
      return [
        [
          method,
          { created: Object.fromEntries(Object.keys(emails).map((k) => [k, { id: `mail-${k}` }])) },
          "i",
        ],
      ];
    };
    const importer = createImporter(request, async () => "unused");

    const outcome = await importer.importMails("a", [mail("1"), mail("2"), mail("3")]);

    expect(outcome).toEqual({
      imported: 1,
      failed: [],
      ids: ["mail-e0", null, null],
      deferred: [1, 2],
    });
    // The import names only the blob that exists, by its id: no reference that cannot resolve.
    expect(calls[1]![0]![1].emails).toEqual({
      e0: { blobId: "blob-0", mailboxIds: { inbox: true }, keywords: {} },
    });
  });

  const large = (): MailToImport => ({ ...mail(""), raw: new Uint8Array(INLINE_LIMIT + 1) });
  const uploadFailing = (status: number) => async () => {
    throw Object.assign(new Error(`Stalwart-Upload: ${status}`), { status });
  };

  it("defers a large mail when Stalwart refuses its upload for the quota (HTTP 429)", async () => {
    // crates/jmap/src/blob/upload.rs: LimitEvent::BlobQuota → RequestError::over_blob_quota (429)
    const importer = createImporter(async () => [], uploadFailing(429));

    expect(await importer.importMails("a", [large()])).toEqual({
      imported: 0,
      failed: [],
      ids: [null],
      deferred: [0],
    });
  });

  it("counts a large mail as failed when its upload fails otherwise", async () => {
    const importer = createImporter(async () => [], uploadFailing(413));

    expect(await importer.importMails("a", [large()])).toEqual({
      imported: 0,
      failed: ["Mail zu groß zum Hochladen"],
      ids: [null],
      deferred: [],
    });
  });
});

describe("importMails, a mail Stalwart refuses for another reason", () => {
  it("counts it as failed, not deferred", async () => {
    // crates/jmap/src/blob/upload.rs: eine leere Mail lehnt Blob/upload mit invalidProperties ab,
    // vor der Prüfung der Upload-Grenze; sie kommt auch im nächsten Lauf nicht durch.
    const request = async (methodCalls: Call[]): Promise<Call[]> => {
      const [[method, args]] = methodCalls as [Call];
      if (method === "Blob/upload")
        return [
          [
            method,
            {
              created: { b0: { id: "blob-0" } },
              notCreated: {
                b1: {
                  type: "invalidProperties",
                  description: "Must specify at least one valid DataSourceObject.",
                },
              },
            },
            "u",
          ],
        ];
      const emails = args.emails as Record<string, unknown>;
      return [
        [
          method,
          { created: Object.fromEntries(Object.keys(emails).map((k) => [k, { id: `mail-${k}` }])) },
          "i",
        ],
      ];
    };
    const importer = createImporter(request, async () => "unused");

    expect(await importer.importMails("a", [mail("1"), mail("")])).toEqual({
      imported: 1,
      failed: ["Must specify at least one valid DataSourceObject."],
      ids: ["mail-e0", null],
      deferred: [],
    });
  });
});

/** Ein Stalwart mit `count` Mails e1…; beantwortet Email/query + Email/get in einer Anfrage. */
const account = (count: number) => {
  const queries: Record<string, unknown>[] = [];
  const request = async (calls: Call[]): Promise<Call[]> => {
    const [[, query, q], [, , g]] = calls as [Call, Call];
    queries.push(query);
    const position = query.position as number;
    const ids = Array.from({ length: count }, (_, n) => `e${n + 1}`).slice(
      position,
      position + (query.limit as number),
    );
    const list = ids.map((id) => ({ id, messageId: id === "e2" ? null : [`${id}@x`, `${id}@y`] }));
    return [
      ["Email/query", { ids }, q],
      ["Email/get", { list }, g],
    ];
  };
  const importer = createImporter(request as never, async () => "blob");
  return { importer, queries };
};

describe("knownMessageIds", () => {
  it("reads the account in pages of 500 until a page is not full", async () => {
    const { importer, queries } = account(1203);
    const known = await importer.knownMessageIds("a");
    expect(queries).toEqual([
      { accountId: "a", position: 0, limit: 500 },
      { accountId: "a", position: 500, limit: 500 },
      { accountId: "a", position: 1000, limit: 500 },
    ]);
    // Jede Mail außer e2 unter ihren beiden IDs.
    expect(known.size).toBe(2404);
    expect(known.get("e1203@y")).toBe("e1203");
    expect(known.has("e2@x")).toBe(false);
  });

  it("asks once more after a full last page, and only for mail since a date", async () => {
    const { importer, queries } = account(500);
    const known = await importer.knownMessageIds("a", new Date("2026-01-02T03:04:05.678Z"));
    expect(queries.map((query) => query.position)).toEqual([0, 500]);
    expect(queries[0]!.filter).toEqual({ after: "2026-01-02T03:04:05Z" });
    expect(known.size).toBe(998);
  });
});

describe("events.parse", () => {
  it("liest ein Feld in anderer Form, als stünde es nicht in der Datei", async () => {
    const entry = { uid: "u1", title: "Fest", start: "2026-11-05T10:00:00" };
    const request = async (): Promise<Call[]> => [
      ["Blob/upload", { created: { b0: { id: "blob" } } }, "u"],
      ["CalendarEvent/parse", { parsed: { blob: [{ ...entry, description: 5 }] } }, "p"],
    ];
    const importer = createImporter(request, async () => "unused");
    expect(await importer.events.parse("a", [""])).toEqual([[entry]]);
  });
});

describe("contacts", () => {
  const card = { uid: "k1", name: { full: "Petra Keller" } };
  const stored = { ...card, emails: { a: null }, notes: { a: { note: 5 } } };

  it("liest ein Feld in anderer Form, als stünde es nicht in der Datei", async () => {
    const request = async (): Promise<Call[]> => [
      ["Blob/upload", { created: { b0: { id: "blob" } } }, "u"],
      ["ContactCard/parse", { parsed: { blob: [stored] } }, "p"],
    ];
    const importer = createImporter(request, async () => "unused");
    expect(await importer.contacts.parse("a", [""])).toEqual([
      [{ ...card, emails: {}, notes: {} }],
    ]);
  });

  it("liest die Karten, die schon da sind, genauso", async () => {
    const request = async (): Promise<Call[]> => [
      ["ContactCard/query", { ids: ["k"] }, "q"],
      ["ContactCard/get", { list: [{ id: "k", name: { full: 5 }, emails: { a: null } }] }, "g"],
    ];
    const importer = createImporter(request, async () => "unused");
    expect(await importer.contacts.known("a")).toEqual([{ id: "k", name: {}, emails: {} }]);
  });
});
