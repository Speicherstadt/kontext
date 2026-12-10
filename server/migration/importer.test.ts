import { describe, expect, it } from "vitest";
import { createImporter, type MailToImport } from "./importer";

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
});

describe("knownMessageIds", () => {
  it("leaves out drafts, so a mail sent from one is not taken for the draft", async () => {
    const filters: unknown[] = [];
    const request = async (methodCalls: Call[]): Promise<Call[]> => {
      filters.push(methodCalls[0]![1].filter);
      return [
        ["Email/query", { ids: [] }, "q"],
        ["Email/get", { list: [] }, "g"],
      ];
    };
    const importer = createImporter(request, async () => "unused");

    await importer.knownMessageIds("anna");
    await importer.knownMessageIds("anna", new Date("2026-12-09T07:00:00.000Z"));

    expect(filters).toEqual([
      { notKeyword: "$draft" },
      { notKeyword: "$draft", after: "2026-12-09T07:00:00Z" },
    ]);
  });
});
