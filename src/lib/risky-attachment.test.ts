// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  fileRisk,
  loadedFileRisk,
  needsZipCheck,
  shownName,
  ZIP_CHECK_LIMIT,
  zipRisk,
} from "./risky-attachment";
import { zipStored } from "./zip";

/**
 * Small ZIP files in fixtures/zip: umlauts-infozip.zip from Info-ZIP's zip 3.0 (zip -r, UTF-8
 * locale), umlauts-python.zip from Python's zipfile, umlauts-7zip.zip from 7-Zip 23.01
 * (7z a -tzip) and umlauts-libarchive.zip from libarchive 3.7.2 (bsdtar --format zip);
 * names-differ.zip and local-unicode-path.zip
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

  it("knows every Office format Microsoft names as macro-enabled, beyond Stalwart's list", () => {
    for (const extension of ["dotm", "xltm", "xlam", "potm", "ppsm", "ppam"]) {
      expect(fileRisk(OCTETS, `Vorlage.${extension}`)).toBe("macro");
      expect(fileRisk(OCTETS, `Vorlage.${extension.toUpperCase()}`)).toBe("macro");
    }
    expect(fileRisk(OCTETS, "rechnung.pdf.xlam")).toBe("disguised");
    for (const extension of ["docx", "dotx", "xltx", "potx"]) {
      expect(fileRisk(OCTETS, `Vorlage.${extension}`)).toBeNull();
    }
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
    expect(zipRisk(zipOf("Vorlagen/Angebot.dotm"))).toBe("riskyInArchive");
    expect(zipRisk(zipOf("Vorlagen/Brief.dotx"))).toBeNull();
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

  it("leaves archives with umlauts from Info-ZIP, Python, 7-Zip and libarchive alone", () => {
    // zip 3.0 (raw UTF-8, no bit 11, UT/ux extra fields) and zipfile (bit 11).
    expect(zipRisk(fixture("umlauts-infozip.zip"))).toBeNull();
    expect(zipRisk(fixture("umlauts-python.zip"))).toBeNull();
    // 7-Zip and libarchive (bsdtar) set bit 11, local and central alike.
    expect(zipRisk(fixture("umlauts-7zip.zip"))).toBeNull();
    expect(zipRisk(fixture("umlauts-libarchive.zip"))).toBeNull();
  });

  it("warns about an archive it cannot read", () => {
    expect(zipRisk(fixture("truncated.zip"))).toBe("unreadableArchive");
  });

  it("leaves an archive of documents alone", () => {
    expect(zipRisk(fixture("pdfs.zip"))).toBeNull();
    expect(zipRisk(zipOf("Fotos/", "Fotos/Bad.jpg", "Aufmaß.v2/Liste.xlsx"))).toBeNull();
  });
});

describe("loadedFileRisk", () => {
  const file = (name: string, type: string, bytes = new Uint8Array([1])) => ({ name, type, bytes });

  it("judges name and type as fileRisk does", () => {
    expect(loadedFileRisk(file("rechnung.pdf.exe", OCTETS))).toBe("disguised");
    expect(loadedFileRisk(file("Angebot.pdf", "text/html"))).toBe("typeMismatch");
    expect(loadedFileRisk(file("Angebot.pdf", "application/pdf"))).toBeNull();
  });

  it("looks into a ZIP file by type or name, whatever its size, as its bytes are at hand", () => {
    const big = zipStored([{ name: "rechnung.js", data: new Uint8Array(ZIP_CHECK_LIMIT + 1) }]);
    expect(loadedFileRisk(file("Belege.zip", "application/zip", zipOf("rechnung.js")))).toBe(
      "riskyInArchive",
    );
    expect(loadedFileRisk(file("Belege", "application/x-zip-compressed", zipOf("a.rar")))).toBe(
      "archiveInArchive",
    );
    expect(loadedFileRisk(file("Belege.zip", OCTETS, big))).toBe("riskyInArchive");
    expect(loadedFileRisk(file("Belege.zip", OCTETS, zipOf("Bad.jpg")))).toBeNull();
  });

  it("does not open other files", () => {
    expect(loadedFileRisk(file("Liste.csv", "text/csv", zipOf("rechnung.js")))).toBeNull();
  });
});

describe("shownName", () => {
  it("shows direction controls instead of letting them turn the name around", () => {
    expect(shownName("Rechnung\u202Efdp.exe")).toBe("Rechnung⟨U+202E⟩fdp.exe");
    expect(shownName("a\u2066b\u200Fc")).toBe("a⟨U+2066⟩b⟨U+200F⟩c");
    expect(shownName("Angebot.pdf")).toBe("Angebot.pdf");
  });
});
