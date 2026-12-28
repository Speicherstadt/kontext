// @vitest-environment node
import { deflateSync } from "node:zlib";
import { describe, expect, it, vi } from "vitest";
import type { JmapClient } from "@/jmap/client";
import type { EmailDetail } from "@/model/jmap";
import { attachmentText, pdfText } from "./attachment-text";

/** A PDF of one page that shows `text`, with a correct cross-reference table. */
const pdf = (text: string): string =>
  pdfAround(text ? `BT /F1 12 Tf 72 720 Td (${text}) Tj ET` : "");

/** The same PDF with its page's content stream given as it stands in the file. */
const pdfAround = (content: string, filter = ""): string => {
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R " +
      "/Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${content.length}${filter} >>\nstream\n${content}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let body = "%PDF-1.7\n";
  const offsets = objects.map((object, i) => {
    const offset = body.length;
    body += `${i + 1} 0 obj\n${object}\nendobj\n`;
    return String(offset).padStart(10, "0");
  });
  const table = offsets.map((offset) => `${offset} 00000 n \n`).join("");
  return `${body}xref\n0 6\n0000000000 65535 f \n${table}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${body.length}\n%%EOF\n`;
};

const read = (
  content: string | Uint8Array<ArrayBuffer>,
  part: { type: string; name: string; size?: number; charset?: string },
  maxChars = 1000,
) => {
  const download = vi.fn(async () => new Blob([content]));
  const email = {
    id: "m1",
    attachments: [{ partId: "2", blobId: "b", size: content.length, ...part }],
  } as unknown as EmailDetail;
  const deps = { client: { download } as unknown as JmapClient, accountId: "a1", email };
  return { download, result: attachmentText(deps, "2", maxChars) };
};

describe("the text of an attachment", () => {
  it("reads a PDF, also one sent as octet-stream", async () => {
    const { result } = read(pdf("Entwurf zur Partnerschaft"), {
      type: "application/octet-stream",
      name: "vorschlag",
    });
    expect(await result).toMatchObject({ pages: 1, text: "Entwurf zur Partnerschaft" });
  });

  it("says that a PDF without text is probably a scan", async () => {
    const { result } = read(pdf(""), { type: "application/pdf", name: "scan.pdf" });
    expect(await result).toMatchObject({ text: "", note: expect.stringContaining("Scan") });
  });

  it("refuses a broken PDF", async () => {
    const { result } = read("%PDF-1.7\nkaputt", { type: "application/pdf", name: "x.pdf" });
    await expect(result).rejects.toThrow("lässt sich nicht lesen");
  });

  it("Angriff: gives up a PDF that takes too long", async () => {
    const bytes = new TextEncoder().encode(pdf("a"));
    await expect(pdfText(bytes, 1000, 0)).rejects.toThrow("dauert zu lange");
  });

  it("reads text and XML, HTML as its source, and cuts long ones", async () => {
    const xml = read("<Invoice/>", { type: "application/xml", name: "xrechnung.xml" });
    expect(await xml.result).toMatchObject({ text: "<Invoice/>" });
    const html = read("<p>Hallo</p>", { type: "text/html", name: "a.html" });
    expect(await html.result).toMatchObject({ text: "<p>Hallo</p>" });
    const long = read("x".repeat(600), { type: "text/plain", name: "a.txt" }, 500);
    expect((await long.result).text).toContain("[gekürzt, 600 Zeichen]");
  });

  it("reads a Windows-1252 file that names no charset, as German bank exports do", async () => {
    // "Müller;Straße" in Windows-1252: ü = 0xFC, ß = 0xDF.
    const bytes = new Uint8Array([77, 0xfc, 108, 108, 101, 114, 59, 83, 116, 114, 97, 0xdf, 101]);
    const csv = read(bytes, { type: "text/csv", name: "umsaetze.csv" });
    expect(await csv.result).toMatchObject({ text: "Müller;Straße" });
  });

  it("reads a UTF-16 file by its byte order mark, as Excel saves Unicode text", async () => {
    const bytes = new Uint8Array(Buffer.from("\uFEFFMüller\tStraße", "utf16le"));
    const txt = read(bytes, { type: "text/plain", name: "umsaetze.txt" });
    expect(await txt.result).toMatchObject({ text: "Müller\tStraße" });
  });

  /** A PDF of well under 1 MB whose one page unpacks to 600 MB of spaces. */
  const bomb = () => {
    const packed = deflateSync(Buffer.alloc(600 * 1024 * 1024, " "), { level: 9 });
    // Latin-1 keeps one character per byte, so lengths and offsets stay right.
    const file = pdfAround(packed.toString("latin1"), " /Filter /FlateDecode");
    return new Uint8Array(Buffer.from(file, "latin1"));
  };

  it("Angriff: gives up a small PDF that unpacks to hundreds of megabytes", async () => {
    // Reading it takes about 2 GB of memory.
    const data = bomb();
    expect(data.length).toBeLessThan(2_000_000);
    await expect(pdfText(data, 1000)).rejects.toThrow("zu viel Speicher");
  }, 60_000);

  it("Angriff: several such PDFs read at once do not add up their memory", async () => {
    const data = bomb();
    const before = process.memoryUsage().rss;
    const seen = [before];
    const watch = setInterval(() => seen.push(process.memoryUsage().rss), 5);
    // One after another, as the reads of one agent start after their downloads.
    await Promise.all(
      Array.from({ length: 8 }, async (_, i) => {
        await new Promise((resolve) => setTimeout(resolve, i * 100));
        await expect(pdfText(data, 1000)).rejects.toThrow("zu viel Speicher");
      }),
    ).finally(() => clearInterval(watch));
    expect(Math.max(...seen) - before).toBeLessThan(1200 * 1024 * 1024);
  }, 60_000);

  it("refuses other formats and too large files, the latter without loading them", async () => {
    const zip = read("PK", { type: "application/zip", name: "a.zip" });
    await expect(zip.result).rejects.toThrow("nur PDF und Textdateien");
    const large = read("x", { type: "application/pdf", name: "a.pdf", size: 10_000_001 });
    await expect(large.result).rejects.toThrow("zu groß");
    expect(large.download).not.toHaveBeenCalled();
  });

  it("refuses a partId that is no attachment of the mail", async () => {
    const email = { id: "m1", attachments: [] } as unknown as EmailDetail;
    const deps = { client: {} as JmapClient, accountId: "a1", email };
    await expect(attachmentText(deps, "9", 500)).rejects.toThrow("keinen Anhang");
  });
});
