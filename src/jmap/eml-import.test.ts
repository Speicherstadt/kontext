import { describe, expect, it } from "vitest";
import type { JmapClient } from "./client";
import { importEmlFiles, importMbox } from "./eml-import";

/** A Stalwart that takes every upload but "kaputt", and refuses to import the blob "b-leer". */
const fakeStalwart = () => {
  const imports: Record<string, unknown>[] = [];
  const client = {
    upload: async (_accountId: string, data: Blob) => {
      const text = await data.text();
      if (text === "kaputt") throw new Error("Hochladen: 413");
      return { blobId: `b-${text}` };
    },
    call: async (method: string, args: { emails: Record<string, { blobId: string }> }) => {
      if (method !== "Email/import") throw new Error(`unexpected ${method}`);
      imports.push(args);
      const entries = Object.entries(args.emails);
      return {
        created: Object.fromEntries(
          entries
            .filter(([, e]) => e.blobId.trim() !== "b-leer")
            .map(([key]) => [key, { id: key }]),
        ),
        notCreated: Object.fromEntries(
          entries
            .filter(([, e]) => e.blobId.trim() === "b-leer")
            .map(([key]) => [key, { type: "invalidEmail", description: "Kein RFC 5322" }]),
        ),
      };
    },
  } as unknown as JmapClient;
  return { client, imports };
};

const eml = (name: string, text: string, receivedAt?: string) => ({
  name,
  data: new Blob([text]),
  receivedAt,
});

describe("importEmlFiles", () => {
  it("imports into the folder, read, with the received time when known", async () => {
    const { client, imports } = fakeStalwart();
    const outcome = await importEmlFiles(client, "acc", "box", [
      eml("a.eml", "a", "2003-07-01T08:52:37Z"),
      eml("b.eml", "b"),
    ]);
    expect(outcome).toEqual({ imported: 2, failed: [] });
    expect(imports[0]).toEqual({
      accountId: "acc",
      emails: {
        e0: {
          blobId: "b-a",
          mailboxIds: { box: true },
          keywords: { $seen: true },
          receivedAt: "2003-07-01T08:52:37Z",
        },
        e1: { blobId: "b-b", mailboxIds: { box: true }, keywords: { $seen: true } },
      },
    });
  });

  it("names the files that failed to upload or import, with the reason", async () => {
    const { client } = fakeStalwart();
    const outcome = await importEmlFiles(client, "acc", "box", [
      eml("gut.eml", "gut"),
      eml("gross.eml", "kaputt"),
      eml("leer.eml", "leer"),
    ]);
    expect(outcome).toEqual({
      imported: 1,
      failed: [
        { name: "gross.eml", reason: "Hochladen: 413" },
        { name: "leer.eml", reason: "Kein RFC 5322" },
      ],
    });
  });

  it("adds up the pages of 50, the uploads that failed first", async () => {
    const { client, imports } = fakeStalwart();
    const files = Array.from({ length: 120 }, (_, i) =>
      eml(`${i}.eml`, i === 119 ? "kaputt" : i % 50 === 7 ? "leer" : `mail ${i}`),
    );
    const outcome = await importEmlFiles(client, "acc", "box", files);
    expect(imports.map((page) => Object.keys(page.emails as object).length)).toEqual([50, 50, 19]);
    expect(outcome.imported).toBe(116);
    expect(outcome.failed.map(({ name }) => name)).toEqual([
      "119.eml",
      "7.eml",
      "57.eml",
      "107.eml",
    ]);
  });
});

describe("importMbox", () => {
  const mbox = (text: string) => new File([text], "Alle Mails.mbox", { type: "application/mbox" });

  it("imports each mail with its date and flags, without Thunderbird's deleted ones", async () => {
    const { client, imports } = fakeStalwart();
    const pages: number[] = [];
    const text = [
      "From a Tue Jul 01 08:52:37 2003",
      "Date: Tue, 1 Jul 2003 10:52:37 +0200",
      "X-Gmail-Labels: Unread,Starred",
      "",
      "From b Tue Jul 01 08:52:37 2003",
      "X-Mozilla-Status: 0009",
      "",
      "From c Tue Jul 01 08:52:37 2003",
      "leer",
    ].join("\n");
    const outcome = await importMbox(client, "acc", "box", mbox(text), (count) =>
      pages.push(count),
    );
    expect(outcome).toEqual({
      imported: 1,
      failed: [{ name: "Alle Mails.mbox #3", reason: "Kein RFC 5322" }],
      found: 3,
    });
    expect(pages).toEqual([1]);
    expect(Object.values((imports[0] as { emails: object }).emails)).toEqual([
      {
        blobId: "b-Date: Tue, 1 Jul 2003 10:52:37 +0200\nX-Gmail-Labels: Unread,Starred\n",
        mailboxIds: { box: true },
        keywords: { $flagged: true },
        receivedAt: "2003-07-01T08:52:37Z",
      },
      { blobId: "b-leer", mailboxIds: { box: true }, keywords: { $seen: true } },
    ]);
  });

  it("goes on page by page, says the running count and counts every mail of the file", async () => {
    const { client, imports } = fakeStalwart();
    const pages: number[] = [];
    const text = Array.from({ length: 120 }, (_, i) =>
      ["From a Tue Jul 01 08:52:37 2003", i === 7 || i === 57 ? "leer" : `mail ${i}`, ""].join(
        "\n",
      ),
    ).join("\n");
    const outcome = await importMbox(client, "acc", "box", mbox(text), (count) =>
      pages.push(count),
    );
    expect(imports.map((page) => Object.keys(page.emails as object).length)).toEqual([50, 50, 20]);
    expect(pages).toEqual([49, 98, 118]);
    expect(outcome).toMatchObject({ imported: 118, found: 120 });
    expect(outcome.failed.map(({ name }) => name)).toEqual([
      "Alle Mails.mbox #8",
      "Alle Mails.mbox #58",
    ]);
  });
});
