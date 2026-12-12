import { describe, expect, it } from "vitest";
import { addToBatch } from "./batch";
import { INLINE_LIMIT, type MailToImport } from "./importer";

const mail = (size: number): MailToImport => ({
  raw: new Uint8Array(size),
  mailboxId: "m",
  keywords: {},
  receivedAt: null,
});
const sizes = (batches: MailToImport[][]) => batches.map((b) => b.map((m) => m.raw.length));

describe("addToBatch", () => {
  it("lets a mail wait with the others while they fit", () => {
    const waiting = [mail(1), mail(2)];
    const next = addToBatch(waiting, mail(3));
    expect(next.send).toEqual([]);
    expect(sizes([next.waiting])).toEqual([[1, 2, 3]]);
    expect(waiting).toHaveLength(2);
  });

  it("sends the 25 that wait before the 26th", () => {
    const next = addToBatch(
      Array.from({ length: 25 }, () => mail(1)),
      mail(7),
    );
    expect(next.send.map((batch) => batch.length)).toEqual([25]);
    expect(sizes([next.waiting])).toEqual([[7]]);
  });

  it("fills a batch to exactly 6 MB, not beyond", () => {
    const fits = addToBatch([mail(4_000_000)], mail(2_000_000));
    expect(fits.send).toEqual([]);
    const over = addToBatch([mail(4_000_000)], mail(2_000_001));
    expect(sizes(over.send)).toEqual([[4_000_000]]);
    expect(sizes([over.waiting])).toEqual([[2_000_001]]);
  });

  it("sends a mail over the limit alone and at once, after what waited", () => {
    const next = addToBatch([mail(5)], mail(INLINE_LIMIT + 1));
    expect(sizes(next.send)).toEqual([[5], [INLINE_LIMIT + 1]]);
    expect(next.waiting).toEqual([]);
    expect(sizes(addToBatch([], mail(INLINE_LIMIT + 1)).send)).toEqual([[], [INLINE_LIMIT + 1]]);
  });

  it("lets a mail of exactly 6 MB wait: it still fits into one request", () => {
    const next = addToBatch([], mail(INLINE_LIMIT));
    expect(next.send).toEqual([]);
    expect(sizes([next.waiting])).toEqual([[INLINE_LIMIT]]);
  });
});
