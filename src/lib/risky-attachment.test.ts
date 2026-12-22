// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { type TnefInput, winmailDat, winmailWithZipEnd } from "../../dev/tnef";
import { cpuTime } from "./cpu-time";
import {
  fileRisk,
  loadedFileRisk,
  needsHead,
  needsZipCheck,
  shownName,
  tnefRisk,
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

const winmailOf = (count: number) =>
  winmailDat(
    Array.from({ length: count }, (_, n) => ({
      shortName: `datei-${n + 1}.bin`,
      data: new Uint8Array([n]),
    })),
  ).slice();

const winmailWith = (...names: string[]) =>
  winmailDat(names.map((shortName) => ({ shortName, data: new Uint8Array([1]) }))).slice();

const OCTETS = "application/octet-stream";
const DOWNLOAD = "application/x-download";

const ascii = (text: string) => new Uint8Array([...text].map((c) => c.charCodeAt(0)));
const PDF = ascii("%PDF-1.7\n%âãÏÓ\n1 0 obj");
const HTML = ascii("<html><body><form>");
const PROGRAM = (() => {
  const head = new Uint8Array(0x100);
  head.set(ascii("MZ"));
  new DataView(head.buffer).setUint32(0x3c, 0x80, true);
  head.set(ascii("PE\0\0"), 0x80);
  return head;
})();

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

  it("drops only the dots and spaces at the very end of a name", () => {
    expect(fileRisk(OCTETS, "bericht . . .exe ..  ")).toBe("program");
    expect(fileRisk(OCTETS, "setup.exe ...  .txt")).toBeNull();
    expect(fileRisk(OCTETS, " . . ")).toBeNull();
  });

  // Geprüft wird ein Verhältnis, nicht die Dauer; die Grenze ist das Zwanzigfache.
  it("reads a name of spaces before its extension in about the time of one of letters", () => {
    const risks = (name: string) => () => Array.from({ length: 200 }, () => fileRisk(OCTETS, name));
    const [spaces, letters] = [`${" ".repeat(2000)}a.exe`, `${"a".repeat(2000)}a.exe`];
    expect(fileRisk(OCTETS, spaces)).toBe("program");
    expect(cpuTime(risks(spaces)) / cpuTime(risks(letters))).toBeLessThan(20);
  });

  it("liest einen Namen aus Trennern oder Steuerzeichen so schnell wie einen aus Buchstaben", () => {
    const risks = (part: string) => () => fileRisk(OCTETS, `${part.repeat(1_000_000)}.exe`);
    const letters = cpuTime(risks("a"));
    for (const part of ["/", "\\", "\x01"]) {
      expect(risks(part)()).toBe("program");
      expect(cpuTime(risks(part)) / letters).toBeLessThan(20);
    }
  });

  it("beurteilt den Namen ohne Steuerzeichen und ohne Leerraum am Ende", () => {
    // C0, DEL, C1, Zeilentrenner; am Ende auch Leerraum wie U+00A0, U+3000 und U+FEFF.
    for (const end of [
      "\n",
      "\r\n",
      "\t",
      "\0",
      "\x01",
      "\x7f",
      "\x85",
      "\u2028",
      "\u00a0",
      "\u3000",
      "\ufeff",
    ]) {
      expect(fileRisk(OCTETS, `setup.exe${end}`)).toBe("program");
      expect(fileRisk(OCTETS, `rechnung.pdf.exe. ${end} .`)).toBe("disguised");
      expect(fileRisk("text/html", `Rechnung.pdf${end}`)).toBe("typeMismatch");
      expect(needsHead(OCTETS, `Rechnung.pdf${end}`)).toBe(true);
      expect(needsZipCheck(OCTETS, `Fotos.zip${end}`, 1000)).toBe(true);
      expect(fileRisk(OCTETS, `Angebot.pdf${end}`)).toBeNull();
    }
    expect(fileRisk(OCTETS, "setup.e\x01x\x9fe")).toBe("program");
    expect(fileRisk(OCTETS, "setup.e\u2028x\u2029e")).toBe("program");
    expect(fileRisk(OCTETS, "Angebot\t2026.pdf")).toBeNull();
  });

  it("liest einen Namen ganz und bis zum Nullbyte", () => {
    expect(fileRisk(OCTETS, "setup.exe\0.pdf")).toBe("program");
    expect(fileRisk(OCTETS, "Angebot.pdf\0.exe")).toBe("disguised");
    expect(needsZipCheck(OCTETS, "Fotos.zip\0.pdf", 1000)).toBe(true);
    expect(fileRisk(OCTETS, "Angebot.pdf\0.pdf")).toBeNull();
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

describe("fileRisk bei einer Endung, die keine Tabelle kennt", () => {
  // Was jedes Objekt erbt, ist keine Endung: „rechnung.constructor“ zählt wie „rechnung.xyz“.
  const INHERITED = ["constructor", "__proto__", "tostring", "valueof", "hasownproperty"];

  it("stuft sie nach dem Namen ein, bei jedem Typ", () => {
    for (const extension of [...INHERITED, "xyz"]) {
      for (const type of ["image/png", "application/pdf", "text/plain", OCTETS, DOWNLOAD]) {
        expect(fileRisk(type, `rechnung.${extension}`)).toBeNull();
        expect(fileRisk(type, `rechnung.pdf.${extension}`)).toBeNull();
        expect(needsHead(type, `rechnung.${extension}`)).toBe(false);
        expect(needsZipCheck(type, `rechnung.${extension}`, 1000)).toBe(false);
      }
    }
  });

  it("warnt weiter vor dem, was der Name sonst zeigt", () => {
    for (const extension of INHERITED) {
      // Die letzte Endung zählt (savedName): hier ist es die riskante.
      expect(fileRisk("image/png", `rechnung.${extension}.exe`)).toBe("program");
      expect(fileRisk(OCTETS, `rechnung.${extension}.html`)).toBe("webpage");
      // U+202E dreht die Anzeige um; das zählt vor jeder Endung.
      expect(fileRisk("image/png", `rechnung\u202Eexe.${extension}`)).toBe("hiddenDirection");
    }
  });

  it("liest die ersten Bytes nur für eine Endung aus der Tabelle der Dokumente", () => {
    for (const extension of INHERITED) {
      expect(fileRisk(OCTETS, `rechnung.${extension}`, HTML)).toBeNull();
      expect(fileRisk(OCTETS, `rechnung.${extension}`, PROGRAM)).toBeNull();
    }
  });
});

describe("fileRisk with the first bytes, for a generic type", () => {
  it("leaves a real PDF alone, also as x-download", () => {
    expect(fileRisk(DOWNLOAD, "Rechnung.pdf", PDF)).toBeNull();
    expect(fileRisk(OCTETS, "Rechnung.pdf", PDF)).toBeNull();
    expect(fileRisk("Application/X-Download; name=x", "Rechnung.pdf", PDF)).toBeNull();
    expect(fileRisk(DOWNLOAD, "Rechnung.pdf", ascii(`${"\n".repeat(200)}%PDF-1.4`))).toBeNull();
  });

  it("sees a program or HTML behind a harmless name", () => {
    expect(fileRisk(OCTETS, "rechnung.pdf", PROGRAM)).toBe("program");
    expect(fileRisk(OCTETS, "rechnung.pdf", HTML)).toBe("webpage");
    expect(fileRisk(DOWNLOAD, "liste.txt", HTML)).toBe("webpage");
    expect(fileRisk(OCTETS, "liste.csv", PROGRAM)).toBe("program");
    expect(fileRisk(OCTETS, "Foto.jpg", HTML)).toBe("webpage");
  });

  it("sees content that does not fit the extension", () => {
    expect(fileRisk(OCTETS, "Brief.docx", ascii("Hallo"))).toBe("contentMismatch");
    expect(fileRisk(DOWNLOAD, "Rechnung.pdf", ascii("Hallo"))).toBe("contentMismatch");
    expect(fileRisk(OCTETS, "Foto.png", PDF)).toBe("contentMismatch");
  });

  it("leaves text without a signature and a fitting Office file alone", () => {
    expect(fileRisk(DOWNLOAD, "liste.txt", ascii("Name;Betrag"))).toBeNull();
    expect(fileRisk(OCTETS, "Brief.docx", ascii("PK\x03\x04\x14\0"))).toBeNull();
  });

  it("leaves an Office file with a password alone: Office keeps it in a compound file", () => {
    // MS-OFFCRYPTO §2.3.4 (ECMA-376 Document Encryption): the encrypted package is stored in a
    // compound file, whose header begins D0 CF 11 E0 A1 B1 1A E1 (MS-CFB §2.2).
    const encrypted = new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0]);
    expect(fileRisk(OCTETS, "Lohnabrechnung.xlsx", encrypted)).toBeNull();
    expect(fileRisk(OCTETS, "Vertrag.docx", encrypted)).toBeNull();
    expect(fileRisk(OCTETS, "Angebot.pptx", encrypted)).toBeNull();
  });

  it("keeps what the name says first", () => {
    expect(fileRisk(OCTETS, "setup.exe", PDF)).toBe("program");
    expect(fileRisk(OCTETS, "rechnung.pdf.exe", PDF)).toBe("disguised");
    // Ein Dokument dem Namen nach, mit versteckter Schreibrichtung: Die Bytes passen, der Name nicht.
    expect(fileRisk(OCTETS, "Rechnung\u2067.pdf", PDF)).toBe("hiddenDirection");
    expect(loadedFileRisk({ name: "Rechnung\u202Efdp.pdf", type: OCTETS, bytes: PDF })).toBe(
      "hiddenDirection",
    );
  });

  it("ignores the bytes for a type that is not generic", () => {
    expect(fileRisk("application/pdf", "Rechnung.pdf", HTML)).toBeNull();
    expect(fileRisk("text/html", "Rechnung.pdf", PDF)).toBe("typeMismatch");
  });

  it("keeps today's answer without the bytes", () => {
    expect(fileRisk(DOWNLOAD, "Rechnung.pdf")).toBe("typeMismatch");
    expect(fileRisk(OCTETS, "Rechnung.pdf")).toBeNull();
  });
});

describe("needsHead", () => {
  it("reads the start of documents with a generic type", () => {
    expect(needsHead(OCTETS, "Rechnung.pdf")).toBe(true);
    expect(needsHead(DOWNLOAD, "liste.TXT")).toBe(true);
    expect(needsHead("binary/octet-stream", "Brief.docx")).toBe(true);
    expect(needsHead("application/force-download", "Foto.jpg")).toBe(true);
  });

  it("does not read what the type or the name already decide", () => {
    expect(needsHead("application/pdf", "Rechnung.pdf")).toBe(false);
    expect(needsHead(OCTETS, "setup.exe")).toBe(false);
    expect(needsHead(OCTETS, "Rechnung\u2067.pdf")).toBe(false);
    expect(needsHead(OCTETS, "README")).toBe(false);
    expect(needsHead(OCTETS, null)).toBe(false);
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

  it("beurteilt den Namen eines Eintrags so, wie er gespeichert wird", () => {
    for (const end of ["\n", "\t", "\0", "\x85", "\u00a0", " .\r\n", "/.", "/ "]) {
      expect(zipRisk(zipOf(`Belege/setup.exe${end}`))).toBe("riskyInArchive");
      expect(zipRisk(zipOf(`Belege/mehr.rar${end}`))).toBe("archiveInArchive");
      expect(zipRisk(zipOf(`Belege/Angebot.pdf${end}`))).toBeNull();
    }
  });

  it("erkennt ein Archiv auch am Namen bis zum Nullbyte", () => {
    const named = (shortName: string) => tnefRisk(winmailDat([{ shortName, data: PDF }]));
    expect(named("mehr.rar\0.pdf")).toBe("archiveInArchive");
    expect(named("Angebot.pdf\0.pdf")).toBeNull();
  });

  it("zählt eine winmail.dat als Archiv", () => {
    for (const name of [
      "winmail.dat",
      "Belege/WinMail.dat",
      "Belege\\winmail.dat",
      "winmail.dat. ",
    ]) {
      expect(zipRisk(zipOf("a.pdf", name))).toBe("archiveInArchive");
    }
    expect(zipRisk(zipOf("winmail.dat", "setup.exe"))).toBe("riskyInArchive");
    expect(zipRisk(zipOf("messwerte.dat", "winmail.dat/liste.txt"))).toBeNull();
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

describe("tnefRisk", () => {
  it("warnt bei einer winmail.dat ab 201 Dateien, bis 200 nicht", () => {
    expect(tnefRisk(winmailOf(200))).toBeNull();
    expect(tnefRisk(winmailOf(201))).toBe("unreadableArchive");
  });

  it("prüft die Namen der enthaltenen Dateien wie bei einem ZIP", () => {
    expect(tnefRisk(winmailWith("Angebot.pdf", "setup.exe"))).toBe("riskyInArchive");
    expect(tnefRisk(winmailWith("rechnung.pdf.exe"))).toBe("riskyInArchive");
    expect(tnefRisk(winmailWith("mehr.rar"))).toBe("archiveInArchive");
    expect(tnefRisk(winmailWith("Angebot.pdf", "Liste.xlsx"))).toBeNull();
  });

  it("nimmt den langen Namen, wie ihn auch die Leseansicht zeigt", () => {
    const data = new Uint8Array([1]);
    expect(tnefRisk(winmailDat([{ shortName: "RECHNU~1", longName: "Rechnung.js", data }]))).toBe(
      "riskyInArchive",
    );
  });

  it("prüft jeden Namen, den eine Datei darin trägt", () => {
    const data = new Uint8Array([1]);
    const risk = (file: Partial<TnefInput>) =>
      tnefRisk(winmailDat([{ shortName: "Angebot.pdf", data, ...file }]));
    expect(risk({ shortName: "setup.exe", longName: "Angebot.pdf" })).toBe("riskyInArchive");
    // PidTagDisplayName, PidTagAttachFilename, PidTagAttachLongFilename, PidTagAttachTransportName
    for (const id of [0x3001, 0x3704, 0x3707, 0x370c]) {
      expect(risk({ texts: [[id, "setup.exe"]] })).toBe("riskyInArchive");
      const twice: [number, string][] = [
        [id, "setup.exe"],
        [id, "Angebot.pdf"],
      ];
      expect(risk({ texts: twice })).toBe("riskyInArchive");
      expect(risk({ texts: [[id, "Angebot.pdf"]] })).toBeNull();
    }
  });

  it("liest einen Namen wie beim ZIP bis zum Nullbyte und auch ganz", () => {
    expect(tnefRisk(winmailWith("setup.exe\0.pdf"))).toBe("riskyInArchive");
    expect(tnefRisk(winmailWith("\0setup.exe"))).toBe("riskyInArchive");
    expect(tnefRisk(winmailWith("Angebot.pdf\0.pdf"))).toBeNull();
  });

  it("prüft auch die Namen der Anhänge, die die Leseansicht nicht zeigt", () => {
    const data = new Uint8Array([1]);
    expect(tnefRisk(winmailDat([{ shortName: "setup.exe", data, embedded: true }]))).toBe(
      "riskyInArchive",
    );
    expect(tnefRisk(winmailDat([{ shortName: "Notiz", data, embedded: true }]))).toBeNull();
  });

  it("prüft die Namen in einer winmail.dat und in einem Outlook-Element darin", () => {
    const outer = (inner: Uint8Array) => winmailDat([{ shortName: "winmail.dat", data: inner }]);
    const item = (inner: Uint8Array) =>
      winmailDat([
        { shortName: "Notiz", data: new Uint8Array(), dataInProperties: true, item: inner },
      ]);
    for (const wrap of [outer, item]) {
      expect(tnefRisk(wrap(winmailWith("setup.exe")))).toBe("riskyInArchive");
      expect(tnefRisk(wrap(wrap(winmailWith("setup.exe"))))).toBe("riskyInArchive");
      expect(tnefRisk(wrap(winmailWith("mehr.rar")))).toBe("archiveInArchive");
      expect(tnefRisk(wrap(winmailWith("Angebot.pdf")))).toBeNull();
    }
  });

  it("hält den Betreff eines Outlook-Elements nicht für einen Dateinamen", () => {
    // Wie IPM-DistList.tnef (tnefparse): attAttachTitle allgemein, PidTagDisplayName der Betreff,
    // in attAttachData ein Hinweis für Programme, die das Element nicht kennen.
    const english =
      "This attachment is a MAPI 1.0 embedded message and is not supported by this mail system.";
    const german =
      "Diese Anlage ist eine eingebettete Nachricht (MAPI 1.0) und wird von diesem Mail-System nicht unterst\xfctzt.";
    const forwarded = (subject: string, inner: Uint8Array, notice = `${english}\0`) =>
      winmailDat([
        {
          shortName: "Untitled Attachment",
          data: Uint8Array.from(notice, (char) => char.charCodeAt(0)),
          embedded: true,
          item: inner,
          texts: [[0x3001, subject]],
        },
      ]);
    for (const subject of ["Angebot example.com", "Frage zu Node.js", "Sicherung.zip"]) {
      expect(tnefRisk(forwarded(subject, winmailDat([])))).toBeNull();
      expect(tnefRisk(forwarded(subject, winmailDat([]), `${german}\0`))).toBeNull();
    }
    const longer = forwarded("setup.exe", winmailDat([]), `${german}\0MZ`);
    expect(tnefRisk(longer)).toBe("riskyInArchive");
    expect(tnefRisk(forwarded("Angebot", winmailWith("setup.exe")))).toBe("riskyInArchive");
    // ytnef 2.1.5 liest 16 Elemente ineinander; das nächste speichert es unter dem Anzeigenamen.
    const nested = (levels: number) =>
      Array.from({ length: levels }).reduce<Uint8Array>(
        (inner) => forwarded("Angebot", inner),
        forwarded("setup.hta", winmailDat([])),
      );
    expect(tnefRisk(nested(15))).toBeNull();
    expect(tnefRisk(nested(16))).toBe("riskyInArchive");
  });

  describe("mit einem Outlook-Element neben anderen Anhängen", () => {
    const ascii8 = (value: string) => Uint8Array.from(value, (char) => char.charCodeAt(0));
    const notice = ascii8(
      "This attachment is a MAPI 1.0 embedded message and is not supported by this mail system.\0",
    );
    const item = (subject: string): TnefInput => ({
      shortName: "Untitled Attachment",
      data: notice,
      embedded: true,
      item: winmailDat([]),
      texts: [[0x3001, subject]],
    });
    const file = (more: Partial<TnefInput> = {}): TnefInput => ({
      shortName: "Angebot.pdf",
      data: PDF,
      ...more,
    });

    it("hält den Betreff des Elements nicht für einen Dateinamen", () => {
      for (const files of [
        [item("Angebot example.com"), file()],
        [file(), item("Angebot example.com")],
        [item("Angebot example.com"), item("Frage zu Node.js"), file()],
      ]) {
        expect(tnefRisk(winmailDat(files))).toBeNull();
      }
    });

    it("prüft weiter jeden Namen der Datei", () => {
      const named = file({ texts: [[0x3001, "setup.exe"]] });
      expect(tnefRisk(winmailDat([item("Angebot"), named]))).toBe("riskyInArchive");
      expect(tnefRisk(winmailDat([named, item("Angebot")]))).toBe("riskyInArchive");
      const both = { ...item("setup.exe"), data: PDF };
      expect(tnefRisk(winmailDat([both, file()]))).toBe("riskyInArchive");
      expect(tnefRisk(winmailDat([{ ...item("setup.exe"), shortName: "" }, file()]))).toBe(
        "riskyInArchive",
      );
    });

    /** Die Datei mit geänderten Bytes am Attribut `id` ihres `nth`-ten Vorkommens. */
    const patched = (winmail: Uint8Array, id: number[], nth: number, at: number, byte: number) => {
      const starts = [...winmail.keys()].filter((start) =>
        id.every((value, offset) => winmail[start + offset] === value),
      );
      return winmail.with(starts[nth]! + at, byte);
    };
    const REND_DATA = [2, 0x02, 0x90, 0x06, 0];
    const TITLE = [2, 0x10, 0x80, 0x01, 0];
    const DATA = [2, 0x0f, 0x80, 0x06, 0];
    const PROPERTIES = [2, 0x05, 0x90, 0x06, 0];

    it("beginnt nur dort einen Anhang, wo es alle Entpacker tun", () => {
      const winmail = winmailDat([item("setup.exe"), file()]);
      expect(tnefRisk(winmail)).toBeNull();
      // Mit anderer Typangabe oder Ebene lesen ihn nicht alle als Beginn.
      expect(tnefRisk(patched(winmail, REND_DATA, 1, 3, 7))).toBe("riskyInArchive");
      expect(tnefRisk(patched(winmail, REND_DATA, 1, 0, 1))).toBe("riskyInArchive");
    });

    it("zählt den Betreff ohne kurzen Namen als Namen", () => {
      const number = [3, 0, 4, 0x37, 0, 0, 0, 0]; // PidTagAttachFilename als PT_LONG
      expect(tnefRisk(winmailDat([{ ...item("setup.exe"), raw: [number] }]))).toBe(
        "riskyInArchive",
      );
    });

    it("zählt den Betreff auch, wenn der kurze Name kein Text ist oder zur Nachricht gehört", () => {
      const bytes = [2, 1, 4, 0x37, 1, 0, 0, 0, 1, 0, 0, 0, 0x61, 0, 0, 0]; // als PT_BINARY
      expect(tnefRisk(winmailDat([{ ...item("setup.exe"), raw: [bytes] }]))).toBe("riskyInArchive");
      const texts: TnefInput["texts"] = [
        [0x3704, "a.txt"],
        [0x3001, "setup.exe"],
      ];
      const named = winmailDat([{ ...item(""), shortName: "", texts }]);
      expect(tnefRisk(named)).toBeNull();
      expect(tnefRisk(patched(named, PROPERTIES, 0, 0, 1))).toBe("riskyInArchive");
    });

    it("zählt den Anzeigenamen eines Anhangs ohne Daten", () => {
      const winmail = winmailDat([file({ texts: [[0x3001, "setup.exe"]] })]);
      // attAttachMetaFile statt attAttachData
      expect(tnefRisk(patched(winmail, DATA, 0, 1, 0x11))).toBe("riskyInArchive");
    });

    it("prüft eine winmail.dat und ein Element auch in einem Anhang vor anderen", () => {
      const packed = winmailDat([file({ shortName: "setup.exe" })]);
      const nested = file({ shortName: "winmail.dat", data: packed });
      expect(tnefRisk(winmailDat([nested, file()]))).toBe("riskyInArchive");
      expect(tnefRisk(winmailDat([{ ...item("Angebot"), item: packed }, file()]))).toBe(
        "riskyInArchive",
      );
    });

    it("liest Daten, Eigenschaften und Beginn auch mit einer anderen Typangabe", () => {
      const both = winmailDat([{ ...item("setup.exe"), data: PDF }]);
      expect(tnefRisk(patched(both, DATA, 0, 3, 7))).toBe("riskyInArchive");
      const long = winmailDat([file({ longName: "setup.exe" })]);
      expect(tnefRisk(patched(long, PROPERTIES, 0, 3, 7))).toBe("riskyInArchive");
      // Der zweite Anhang ohne attAttachTitle: Der Titel des ersten gilt nicht für ihn.
      const untitled = patched(winmailDat([item("Angebot"), item("setup.exe")]), TITLE, 1, 1, 0x12);
      expect(tnefRisk(patched(untitled, REND_DATA, 1, 3, 7))).toBe("riskyInArchive");
    });

    it("liest einen Titel auch mit einer anderen Typangabe", () => {
      const winmail = winmailDat([file({ shortName: "setup.exe" })]);
      expect(tnefRisk(patched(winmail, TITLE, 0, 3, 7))).toBe("riskyInArchive");
    });
  });

  describe("bei Eigenschaften, die Entpacker verschieden lesen", () => {
    const withRaw = (...raw: number[][]) =>
      tnefRisk(winmailDat([{ shortName: "Angebot.pdf", data: PDF, raw }]));
    const chars = (value: string) => [...value].map((char) => char.charCodeAt(0));

    it("gilt sie als nicht lesbar, wenn die Länge nicht feststeht", () => {
      const eight = [1, 0, 0, 0, 0, 0, 0, 0];
      expect(withRaw([6, 0, 0x66, 0x66, ...eight])).toBe("unreadableArchive"); // PT_CURRENCY
      expect(withRaw([7, 0, 0x66, 0x66, ...eight])).toBe("unreadableArchive"); // PT_APPTIME
      expect(withRaw([5, 0, 0x66, 0x66, ...eight])).toBeNull(); // PT_DOUBLE
      expect(withRaw([0x40, 0, 0x66, 0x66, ...eight])).toBeNull(); // PT_SYSTIME
    });

    it("gilt sie als nicht lesbar, wenn die Zahl der Werte nicht eins ist", () => {
      const value = [1, 0, 0, 0, 0x61, 0, 0, 0];
      expect(withRaw([0x1e, 0, 0x66, 0x66, 1, 0, 0, 0, ...value])).toBeNull();
      expect(withRaw([0x1e, 0, 0x66, 0x66, 2, 0, 0, 0, ...value, ...value])).toBe(
        "unreadableArchive",
      );
      expect(withRaw([0x1e, 0, 0x66, 0x66, 0, 0, 0, 0])).toBe("unreadableArchive");
      expect(withRaw([0x1e, 0x10, 4, 0x37, 2, 0, 0, 0, ...value, ...value])).toBe(
        "unreadableArchive",
      );
    });

    it("gilt sie als nicht lesbar, wenn eine Eigenschaft mehrere Namen hat", () => {
      const named = (kind: number) => [
        ...[3, 0, 1, 0x80, ...new Array(16).fill(0), kind, 0, 0, 0],
        ...[4, 0, 0, 0, 0x61, 0, 0, 0, 1, 0, 0, 0],
      ];
      expect(withRaw(named(1))).toBeNull();
      expect(withRaw(named(2))).toBe("unreadableArchive");
    });

    it("gilt sie als nicht lesbar, wenn ein Text in umgekehrter Bytefolge beginnt", () => {
      const unicode = (...bytes: number[]) => [
        ...[0x1f, 0, 7, 0x37, 1, 0, 0, 0, bytes.length, 0, 0, 0],
        ...bytes,
      ];
      expect(withRaw(unicode(0xfe, 0xff, 0, 0x61))).toBe("unreadableArchive");
      expect(withRaw(unicode(0xff, 0xfe, 0x61, 0))).toBeNull();
    });

    it("gilt sie als nicht lesbar mit einer Codepage, in der ASCII andere Bytes hat", () => {
      const inCodepage = (oemCodepage: number, shortName = "Angebot.pdf") =>
        winmailDat([{ shortName, data: PDF }], { oemCodepage });
      // EBCDIC und UTF-7 (learn.microsoft.com, „Code Page Identifiers“)
      for (const codepage of [37, 273, 500, 1026, 1047, 1140, 1149, 20273, 20924, 21025, 65000]) {
        expect(tnefRisk(inCodepage(codepage))).toBe("unreadableArchive");
      }
      const nested = { shortName: "winmail.dat", data: inCodepage(500) };
      expect(tnefRisk(winmailDat([nested]))).toBe("unreadableArchive");
      // attOemCodepage mit einer anderen Typangabe, hinter attTnefVersion
      const winmail = inCodepage(500);
      const at = winmail.findIndex((byte, start) => byte === 7 && winmail[start + 1] === 0x90);
      expect(tnefRisk(winmail.with(at + 2, 7))).toBe("unreadableArchive");
      // Auch Seiten, die ein Browser nicht kennt; dort steht ASCII an derselben Stelle.
      for (const codepage of [437, 850, 852, 864, 932, 1252, 20127, 20866, 20936, 28591, 65001]) {
        expect(tnefRisk(inCodepage(codepage))).toBeNull();
        expect(tnefRisk(inCodepage(codepage, "setup.exe"))).toBe("riskyInArchive");
      }
    });

    it("prüft auch einen Namen, dessen Eigenschaft über ihre Nummer benannt ist", () => {
      const named = (value: string, high = 0) => [
        ...[0x1e, 0, 1, 0x80, ...new Array(16).fill(0), 0, 0, 0, 0, 7, 0x37, high, 0],
        ...[1, 0, 0, 0, 12, 0, 0, 0, ...chars(value.padEnd(12, "\0"))],
      ];
      expect(withRaw(named("setup.exe"))).toBe("riskyInArchive");
      expect(withRaw(named("setup.exe", 1))).toBe("riskyInArchive");
      expect(withRaw(named("Angebot.pdf"))).toBeNull();
    });
  });

  it("entschlüsselt nur Namen, nicht den Inhalt einer Datei in den Eigenschaften", () => {
    const decode = vi.spyOn(TextDecoder.prototype, "decode");
    const file = { shortName: "Angebot.pdf", data: new Uint8Array(50_000), dataInProperties: true };
    expect(tnefRisk(winmailDat([file]))).toBeNull();
    const sizes = decode.mock.calls.map(([bytes]) => bytes?.byteLength ?? 0);
    decode.mockRestore();
    expect(Math.max(...sizes)).toBeLessThan(100);
  });

  it("warnt bei einer winmail.dat, die sich nicht lesen lässt", () => {
    const whole = winmailWith("Angebot.pdf");
    expect(tnefRisk(whole.subarray(0, whole.length - 5))).toBe("unreadableArchive");
    expect(tnefRisk(ascii("kein TNEF"))).toBe("unreadableArchive");
  });

  it("warnt nicht bei einer lesbaren ohne Dateien", () => {
    expect(tnefRisk(winmailDat([]))).toBeNull();
  });
});

describe("loadedFileRisk", () => {
  const file = (name: string, type: string, bytes = new Uint8Array([1])) => ({ name, type, bytes });

  it("judges name and type as fileRisk does", () => {
    expect(loadedFileRisk(file("rechnung.pdf.exe", OCTETS))).toBe("disguised");
    expect(loadedFileRisk(file("Angebot.pdf", "text/html"))).toBe("typeMismatch");
    expect(loadedFileRisk(file("Angebot.pdf", "application/pdf"))).toBeNull();
  });

  it("lets the first bytes decide for a document with a generic type, as on the cards", () => {
    expect(loadedFileRisk(file("Rechnung.pdf", DOWNLOAD, PDF))).toBeNull();
    expect(loadedFileRisk(file("rechnung.pdf", OCTETS, PROGRAM))).toBe("program");
    expect(loadedFileRisk(file("liste.txt", OCTETS, HTML))).toBe("webpage");
    expect(loadedFileRisk(file("Angebot.docx", OCTETS, PDF))).toBe("contentMismatch");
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

  it("warnt bei einer winmail.dat ab 201 Dateien wie auf den Karten, nach Typ oder Name", () => {
    const tnef = "application/ms-tnef";
    expect(loadedFileRisk(file("winmail.dat", tnef, winmailOf(200)))).toBeNull();
    expect(loadedFileRisk(file("winmail.dat", OCTETS, winmailOf(201)))).toBe("unreadableArchive");
    expect(loadedFileRisk(file("Anlagen", tnef, winmailOf(201)))).toBe("unreadableArchive");
  });

  it("prüft, was eine winmail.dat enthält, nach Typ oder Name", () => {
    const winmail = winmailWith("setup.exe");
    expect(loadedFileRisk(file("winmail.dat", OCTETS, winmail))).toBe("riskyInArchive");
    expect(loadedFileRisk(file("Anlagen", "application/ms-tnef", winmail))).toBe("riskyInArchive");
    expect(loadedFileRisk(file("winmail.dat", OCTETS))).toBe("unreadableArchive");
  });

  it("erkennt eine winmail.dat an dem Namen, unter dem sie gespeichert wird", () => {
    for (const name of ["winmail.dat\n", "winmail.dat. ", "winmail.dat\0.bin"]) {
      expect(loadedFileRisk(file(name, "image/png", winmailWith("setup.exe")))).toBe(
        "riskyInArchive",
      );
    }
  });

  it("zählt die Dateien einer winmail.dat auch, wenn Typ oder Name ein ZIP nennen", () => {
    const winmail = winmailWithZipEnd(winmailOf(201));
    expect(zipRisk(winmail)).toBeNull();
    expect(loadedFileRisk(file("winmail.dat", "application/zip", winmail))).toBe(
      "unreadableArchive",
    );
    expect(loadedFileRisk(file("Anlagen.zip", "application/ms-tnef", winmail))).toBe(
      "unreadableArchive",
    );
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
