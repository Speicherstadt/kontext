import PostalMime from "postal-mime";
import { describe, expect, it } from "vitest";
import { contentPart, type MimeAttachment } from "./mime";
import { parsedFiles } from "./parsed-files";

const filesIn = async (entity: string) =>
  parsedFiles(entity, (await PostalMime.parse(`MIME-Version: 1.0\r\n${entity}`)).attachments);

const mail = (attachments: MimeAttachment[], text = "Anbei die Liste.") =>
  contentPart({ text, html: `<p>${text}</p>`, attachments }, "x");

/** „Müller“ in windows-1252. */
const bytes = new Uint8Array([0x4d, 0xfc, 0x6c, 0x6c, 0x65, 0x72]);

describe("the files of a mail as it was decrypted", () => {
  it("keep the charset their text names, whatever stands beside them", async () => {
    const files = await filesIn(
      mail(
        [
          { name: "Plan.pdf", type: "application/pdf", bytes },
          { name: "Kunden Übersicht.csv", type: "text/csv; charset=windows-1252", bytes },
          { name: "ohne.txt", type: "text/plain", bytes },
          { name: "notiz.txt", type: 'text/plain; charset="iso-8859-15"', bytes },
        ],
        "Hallo\r\n-- \r\nContent-Type: text/plain; charset=koi8-r; name=falsch.txt",
      ),
    );
    expect(files.map(({ name, type, charset }) => [name, type, charset])).toEqual([
      ["Plan.pdf", "application/pdf", undefined],
      ["Kunden Übersicht.csv", "text/csv", "windows-1252"],
      ["ohne.txt", "text/plain", undefined],
      ["notiz.txt", "text/plain", "iso-8859-15"],
    ]);
    expect(files[1]?.bytes).toEqual(bytes);
  });

  it("read a folded header, with the name only behind the disposition", async () => {
    const [file] = await filesIn(
      [
        'Content-Type: multipart/mixed; boundary="b"',
        "",
        "--b",
        "Content-Type: text/csv;",
        "\tcharset=windows-1252",
        "Content-Disposition: attachment;",
        ' filename="liste.csv"',
        "Content-Transfer-Encoding: base64",
        "",
        "TfxsbGVy",
        "--b--",
        "",
      ].join("\n"),
    );
    expect(file).toMatchObject({ name: "liste.csv", type: "text/csv", charset: "windows-1252" });
  });

  it("name UTF-8 for an appointment, which the parser rewrites as such", async () => {
    const ics = new TextEncoder().encode("BEGIN:VCALENDAR\nEND:VCALENDAR\n");
    const type = "text/calendar; charset=windows-1252";
    const [file] = await filesIn(mail([{ name: "termin.ics", type, bytes: ics }]));
    expect(file?.charset).toBe("utf-8");
  });
});
