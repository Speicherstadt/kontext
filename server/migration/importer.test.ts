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
