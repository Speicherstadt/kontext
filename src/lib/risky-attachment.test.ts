// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { fileRisk, needsZipCheck, shownName, ZIP_CHECK_LIMIT, zipRisk } from "./risky-attachment";
import { zipStored } from "./zip";

/**
 * Small ZIP files in fixtures/zip: umlauts-infozip.zip from Info-ZIP's zip 3.0 (zip -r, UTF-8
 * locale), umlauts-python.zip from Python's zipfile; names-differ.zip and local-unicode-path.zip
 * written byte by byte with struct.pack after APPNOTE 4.3.7 and 4.3.12.
 */
const fixture = (name: string) =>
  new Uint8Array(readFileSync(new URL(`./fixtures/zip/${name}`, import.meta.url)));

const zipOf = (...names: string[]) =>
  zipStored(names.map((name) => ({ name, data: new Uint8Array([1]) })));

const OCTETS = "application/octet-stream";

describe("fileRisk", () => {
  it("knows programs, disk images, HTML and Office with macros (Stalwart's BAD list)", () => {
    expect(fileRisk("application/x-msdownload", "setup.exe")).toBe("program");
    expect(fileRisk(OCTETS, "Rechnung.LNK")).toBe("program");
    expect(fileRisk(OCTETS, "rechnung.js")).toBe("program");
    expect(fileRisk("application/x-iso9660-image", "Lieferschein.iso")).toBe("diskImage");
    expect(fileRisk("text/html", "Anmeldung.html")).toBe("webpage");
    expect(fileRisk(OCTETS, "Angebot.docm")).toBe("macro");
    expect(fileRisk(OCTETS, "Preise.xlsm")).toBe("macro");
  });

  it("sees a program dressed up as a document", () => {
    expect(fileRisk(OCTETS, "rechnung.pdf.exe")).toBe("disguised");
    expect(fileRisk(OCTETS, "Foto.JPG.scr")).toBe("disguised");
    expect(fileRisk(OCTETS, "setup.v2.exe")).toBe("program");
  });

  it("sees a program whose name ends in dots or spaces, which Windows drops", () => {
    expect(fileRisk(OCTETS, "setup.exe.")).toBe("program");
    expect(fileRisk(OCTETS, "setup.exe . ")).toBe("program");
    expect(fileRisk(OCTETS, "rechnung.pdf.exe ")).toBe("disguised");
  });

  it("sees characters that turn the name around (U+202E)", () => {
    // Shown as "Rechnungexe.pdf", but ends in .pdf only to the eye.
    expect(fileRisk(OCTETS, "Rechnung‮fdp.exe")).toBe("hiddenDirection");
    expect(fileRisk("application/pdf", "Rechnung⁧.pdf")).toBe("hiddenDirection");
  });

  it("sees a type that does not fit the extension", () => {
    expect(fileRisk("text/html", "Rechnung.pdf")).toBe("typeMismatch");
    expect(fileRisk("application/pdf; name=x", "Rechnung.pdf")).toBeNull();
    expect(fileRisk("APPLICATION/X-PDF", "Rechnung.pdf")).toBeNull();
    expect(fileRisk(OCTETS, "Rechnung.pdf")).toBeNull();
  });

  it("leaves documents, photos and archives alone", () => {
    expect(fileRisk("application/pdf", "Angebot.pdf")).toBeNull();
    expect(
      fileRisk(
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "Brief.docx",
      ),
    ).toBeNull();
    expect(fileRisk("image/jpeg", "Foto.jpg")).toBeNull();
    expect(fileRisk("application/zip", "Fotos.zip")).toBeNull();
    expect(fileRisk(OCTETS, null)).toBeNull();
    expect(fileRisk(OCTETS, "README")).toBeNull();
  });
});

describe("needsZipCheck", () => {
  it("looks into ZIP files up to the limit", () => {
    expect(needsZipCheck("application/zip", "Fotos.zip", 1000)).toBe(true);
    expect(needsZipCheck(OCTETS, "Fotos.ZIP", 1000)).toBe(true);
    expect(needsZipCheck("application/x-zip-compressed", "Fotos", 1000)).toBe(true);
    expect(needsZipCheck("application/zip", "Fotos.zip", ZIP_CHECK_LIMIT + 1)).toBe(false);
    expect(needsZipCheck("application/pdf", "Angebot.pdf", 1000)).toBe(false);
  });
});

describe("zipRisk", () => {
  it("finds a risky file inside", () => {
    expect(zipRisk(fixture("script.zip"))).toBe("riskyInArchive");
    expect(zipRisk(zipOf("Belege/rechnung.pdf.exe"))).toBe("riskyInArchive");
    expect(zipRisk(zipOf("Belege/setup.exe."))).toBe("riskyInArchive");
  });

  it("finds an encrypted archive", () => {
    expect(zipRisk(fixture("encrypted.zip"))).toBe("encryptedArchive");
  });

  it("finds an archive in the archive", () => {
    expect(zipRisk(fixture("nested.zip"))).toBe("archiveInArchive");
    expect(zipRisk(zipOf("a.pdf", "mehr.rar"))).toBe("archiveInArchive");
  });

  it("finds names that differ between central directory and local header", () => {
    // a.pdf in the central directory, a.exe in the local header (python -I: "File name in
    // directory 'a.pdf' and header b'a.exe' differ").
    expect(zipRisk(fixture("names-differ.zip"))).toBe("namesDiffer");
  });

  it("finds a risky name only in the local Unicode Path field", () => {
    expect(zipRisk(fixture("local-unicode-path.zip"))).toBe("riskyInArchive");
  });

  it("leaves archives with umlauts from Info-ZIP and Python alone", () => {
    // zip 3.0 (raw UTF-8, no bit 11, UT/ux extra fields) and zipfile (bit 11).
    expect(zipRisk(fixture("umlauts-infozip.zip"))).toBeNull();
    expect(zipRisk(fixture("umlauts-python.zip"))).toBeNull();
  });

  it("warns about an archive it cannot read", () => {
    expect(zipRisk(fixture("truncated.zip"))).toBe("unreadableArchive");
  });

  it("leaves an archive of documents alone", () => {
    expect(zipRisk(fixture("pdfs.zip"))).toBeNull();
    expect(zipRisk(zipOf("Fotos/", "Fotos/Bad.jpg", "Aufmaß.v2/Liste.xlsx"))).toBeNull();
  });
});

describe("shownName", () => {
  it("shows direction controls instead of letting them turn the name around", () => {
    expect(shownName("Rechnung\u202Efdp.exe")).toBe("Rechnung⟨U+202E⟩fdp.exe");
    expect(shownName("a\u2066b\u200Fc")).toBe("a⟨U+2066⟩b⟨U+200F⟩c");
    expect(shownName("Angebot.pdf")).toBe("Angebot.pdf");
  });
});
