// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { zipStored } from "./zip";
import { listZip, MAX_ZIP_ENTRIES } from "./zip-listing";

/** Small ZIP files made with Info-ZIP's zip (zip -X, zip -P for the encrypted one). */
const fixture = (name: string) =>
  new Uint8Array(readFileSync(new URL(`./fixtures/zip/${name}`, import.meta.url)));

const file = (name: string) => ({ name, data: new TextEncoder().encode(name) });

describe("listZip", () => {
  it("also reads the name in each local file header and sees when it differs", () => {
    // Central directory a.pdf, local header a.exe (src/lib/fixtures/zip/names-differ.zip).
    expect(listZip(fixture("names-differ.zip"))).toEqual({
      ok: true,
      entries: [
        { name: "a.pdf", encrypted: false },
        { name: "a.exe", encrypted: false },
      ],
      namesDiffer: true,
    });
  });

  it("reads the names in the central directory", () => {
    expect(listZip(fixture("pdfs.zip"))).toEqual({
      ok: true,
      entries: [
        { name: "Rechnung.pdf", encrypted: false },
        { name: "Angebot.pdf", encrypted: false },
      ],
      namesDiffer: false,
    });
  });

  it("sees an encrypted entry", () => {
    expect(listZip(fixture("encrypted.zip"))).toEqual({
      ok: true,
      entries: [{ name: "Rechnung.pdf", encrypted: true }],
      namesDiffer: false,
    });
  });

  it("reads UTF-8 names and an end record followed by a comment", () => {
    const zip = zipStored([file("Aufmaß Küche.pdf")]);
    const comment = new TextEncoder().encode("Kommentar");
    const withComment = new Uint8Array(zip.length + comment.length);
    withComment.set(zip);
    withComment.set(comment, zip.length);
    // The comment's length in the end record (APPNOTE 4.3.16).
    new DataView(withComment.buffer).setUint16(zip.length - 2, comment.length, true);
    expect(listZip(withComment)).toEqual({
      ok: true,
      entries: [{ name: "Aufmaß Küche.pdf", encrypted: false }],
      namesDiffer: false,
    });
  });

  it("calls a cut-off or foreign file unreadable", () => {
    expect(listZip(fixture("truncated.zip"))).toEqual({ ok: false });
    expect(listZip(new Uint8Array(0))).toEqual({ ok: false });
    expect(listZip(new TextEncoder().encode("%PDF-1.4 kein Archiv"))).toEqual({ ok: false });
  });

  it("does not follow offsets beyond the file", () => {
    const zip = zipStored([file("a.pdf")]);
    const view = new DataView(zip.buffer);
    const end = zip.length - 22;
    const broken = zip.slice();
    new DataView(broken.buffer).setUint32(end + 16, 0xfffffff0, true);
    expect(listZip(broken)).toEqual({ ok: false });
    // An entry whose name runs past the central directory.
    const long = zip.slice();
    const entry = view.getUint32(end + 16, true);
    new DataView(long.buffer).setUint16(entry + 28, 0xffff, true);
    expect(listZip(long)).toEqual({ ok: false });
    // More entries claimed than there are.
    const more = zip.slice();
    new DataView(more.buffer).setUint16(end + 10, 2, true);
    expect(listZip(more)).toEqual({ ok: false });
  });

  it("does not read more entries than the limit", () => {
    const zip = zipStored([file("a.pdf")]);
    new DataView(zip.buffer).setUint16(zip.length - 22 + 10, MAX_ZIP_ENTRIES + 1, true);
    expect(listZip(zip)).toEqual({ ok: false });
  });
});
