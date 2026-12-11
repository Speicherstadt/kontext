// @vitest-environment node
// Angriffe auf die Warnung: präparierte ZIP-Dateien und Namen, die Entpacker anders lesen.
import { describe, expect, it } from "vitest";
import { fileRisk, needsZipCheck, zipRisk } from "./risky-attachment";
import { crc32 } from "./zip";

type Entry = { name: Uint8Array; data: Uint8Array; extra?: Uint8Array };
const enc = (s: string) => new TextEncoder().encode(s);

/** Ein gespeicherter (nicht komprimierter) ZIP nach APPNOTE 4.3; `count` überschreibt die Zahl im End-Record. */
const build = (entries: Entry[], count = entries.length): Uint8Array => {
  const locals: Uint8Array[] = [];
  const centrals: Uint8Array[] = [];
  let offset = 0;
  for (const e of entries) {
    const extra = e.extra ?? new Uint8Array();
    const crc = crc32(e.data);
    const l = new Uint8Array(30 + e.name.length + extra.length + e.data.length);
    const lv = new DataView(l.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 10, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, e.data.length, true);
    lv.setUint32(22, e.data.length, true);
    lv.setUint16(26, e.name.length, true);
    lv.setUint16(28, extra.length, true);
    l.set(e.name, 30);
    l.set(extra, 30 + e.name.length);
    l.set(e.data, 30 + e.name.length + extra.length);
    const c = new Uint8Array(46 + e.name.length + extra.length);
    const cv = new DataView(c.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 10, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, e.data.length, true);
    cv.setUint32(24, e.data.length, true);
    cv.setUint16(28, e.name.length, true);
    cv.setUint16(30, extra.length, true);
    cv.setUint32(42, offset, true);
    c.set(e.name, 46);
    c.set(extra, 46 + e.name.length);
    locals.push(l);
    centrals.push(c);
    offset += l.length;
  }
  const cdSize = centrals.reduce((n, c) => n + c.length, 0);
  const out = new Uint8Array(offset + cdSize + 22);
  let at = 0;
  for (const p of [...locals, ...centrals]) {
    out.set(p, at);
    at += p.length;
  }
  const ev = new DataView(out.buffer, at);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, count, true);
  ev.setUint16(10, count, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, offset, true);
  return out;
};

/** Info-ZIP Unicode Path Extra Field 0x7075 (APPNOTE 4.6.9): Version 1, CRC des Kopf-Namens, UTF-8-Name. */
const unicodePath = (headerName: Uint8Array, realName: string): Uint8Array => {
  const name = enc(realName);
  const f = new Uint8Array(4 + 5 + name.length);
  const v = new DataView(f.buffer);
  v.setUint16(0, 0x7075, true);
  v.setUint16(2, 5 + name.length, true);
  f[4] = 1;
  v.setUint32(5, crc32(headerName), true);
  f.set(name, 9);
  return f;
};

const pdf = { name: enc("Rechnung.pdf"), data: enc("%PDF-1.4") };
const exe = { name: enc("Rechnung.exe"), data: enc("MZ evil") };

describe("Angriff: riskante Datei im ZIP unbemerkt", () => {
  it("Zahl der Einträge im End-Record kleiner als das Central Directory", () => {
    const zip = build([pdf, exe], 1);
    expect(zipRisk(zip)).not.toBeNull();
  });

  it("Name im Unicode-Path-Feld 0x7075 statt im Kopf", () => {
    const shown = enc("Rechnung.pdf");
    const zip = build([
      { name: shown, data: enc("MZ evil"), extra: unicodePath(shown, "Rechnung.exe") },
    ]);
    expect(zipRisk(zip)).not.toBeNull();
  });

  it("Name mit NUL-Byte: Rechnung.exe\\0.pdf", () => {
    const zip = build([{ name: enc("Rechnung.exe\0.pdf"), data: enc("MZ evil") }]);
    expect(zipRisk(zip)).not.toBeNull();
  });

  it("Name mit Punkt oder Leerzeichen am Ende im ZIP: Rechnung.exe.", () => {
    const zip = build([{ name: enc("Rechnung.exe."), data: enc("MZ evil") }]);
    expect(zipRisk(zip)).not.toBeNull();
  });

  it("lässt ein ordentliches Archiv mit Unicode-Path-Feld in Ruhe", () => {
    const shown = enc("Aufma\xdf.pdf");
    const zip = build([
      { name: shown, data: enc("%PDF"), extra: unicodePath(shown, "Aufmaß.pdf") },
      pdf,
    ]);
    expect(zipRisk(zip)).toBeNull();
  });
});

describe("Angriff: Anhangsname umgeht die Erkennung", () => {
  it.each(["Rechnung.exe.", "Rechnung.exe ", "Rechnung.pdf.exe. . "])("%j", (name) => {
    expect(fileRisk("application/octet-stream", name)).not.toBeNull();
  });
});

const u16 = (v: DataView, o: number, x: number) => v.setUint16(o, x, true);
const u32 = (v: DataView, o: number, x: number) => v.setUint32(o, x, true);
const local = (name: Uint8Array, data: Uint8Array) => {
  const b = new Uint8Array(30 + name.length + data.length);
  const v = new DataView(b.buffer);
  u32(v, 0, 0x04034b50);
  u16(v, 4, 20);
  u32(v, 14, crc32(data));
  u32(v, 18, data.length);
  u32(v, 22, data.length);
  u16(v, 26, name.length);
  b.set(name, 30);
  b.set(data, 30 + name.length);
  return b;
};
const central = (name: Uint8Array, data: Uint8Array, offset: number) => {
  const b = new Uint8Array(46 + name.length);
  const v = new DataView(b.buffer);
  u32(v, 0, 0x02014b50);
  u16(v, 4, 20);
  u16(v, 6, 20);
  u32(v, 16, crc32(data));
  u32(v, 20, data.length);
  u32(v, 24, data.length);
  u16(v, 28, name.length);
  u32(v, 42, offset);
  b.set(name, 46);
  return b;
};
const endRecord = (count: number, size: number, start: number) => {
  const b = new Uint8Array(22);
  const v = new DataView(b.buffer);
  u32(v, 0, 0x06054b50);
  u16(v, 8, count);
  u16(v, 10, count);
  u32(v, 12, size);
  u32(v, 16, start);
  return b;
};
const concat = (...parts: Uint8Array[]) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
};
const single = (name: string) => {
  const n = enc(name),
    d = enc("x");
  const l = local(n, d),
    c = central(n, d, 0);
  return concat(l, c, endRecord(1, c.length, l.length));
};

describe("Angriff: Einträge, die Entpacker anders finden", () => {
  // unzip 6.0 und Python zipfile lesen das Verzeichnis ab Ende-Record minus Größe, wenn zwischen
  // Verzeichnis und End-Record Bytes liegen ("51 extra bytes ... attempting to process anyway"),
  // und listen dann nur b.exe.
  it("Lücke vor dem End-Record: unzip sieht ein zweites Verzeichnis mit b.exe", () => {
    const a = enc("a.txt"),
      b = enc("b.exe");
    const da = enc("x".repeat(40)),
      db = enc("MZ");
    const la = local(a, da),
      lb = local(b, db);
    const cda = central(a, da, 0);
    const cdb = central(b, db, la.length - cda.length);
    const zip = concat(la, lb, cda, cdb, endRecord(1, cda.length, la.length + lb.length));
    expect(zipRisk(zip)).not.toBeNull();
  });

  // Windows speichert "rechnung.zip." als "rechnung.zip" (savedName), die ZIP-Prüfung greift nicht.
  it("ZIP mit Punkt am Ende wird geprüft", () => {
    expect(needsZipCheck("application/octet-stream", "rechnung.zip.", 200)).toBe(true);
  });

  it("ZIP im ZIP mit Punkt am Ende", () => {
    expect(zipRisk(single("innen.zip."))).toBe("archiveInArchive");
  });
});

describe("Angriff: Local Header, auf den das Verzeichnis zeigt (APPNOTE 4.3.7, 4.4.16)", () => {
  /** Ein ZIP mit einem Eintrag, dessen Central-Directory-Eintrag `patch` verändert. */
  const patched = (patch: (zip: Uint8Array, view: DataView, centralAt: number) => void) => {
    const zip = single("Rechnung.pdf");
    const view = new DataView(zip.buffer);
    const centralAt = view.getUint32(zip.length - 22 + 16, true);
    patch(zip, view, centralAt);
    return zip;
  };

  it("Offset des Local Header hinter dem Dateiende", () => {
    const zip = patched((_z, v, c) => v.setUint32(c + 42, 0xffff_fff0, true));
    expect(() => zipRisk(zip)).not.toThrow();
    expect(zipRisk(zip)).toBe("unreadableArchive");
  });

  it("falsche Signatur im Local Header", () => {
    const zip = patched((z) => z.set([0x50, 0x4b, 0x07, 0x08], 0));
    expect(zipRisk(zip)).toBe("unreadableArchive");
  });

  it("Namenslänge im Local Header über das Dateiende hinaus", () => {
    const zip = patched((_z, v) => v.setUint16(26, 0xffff, true));
    expect(() => zipRisk(zip)).not.toThrow();
    expect(zipRisk(zip)).toBe("unreadableArchive");
  });

  it("Länge des Extra-Felds im Local Header über das Dateiende hinaus", () => {
    const zip = patched((_z, v) => v.setUint16(28, 0xffff, true));
    expect(zipRisk(zip)).toBe("unreadableArchive");
  });

  it("Local Header so weit hinten, dass sein Kopf nicht mehr in die Datei passt", () => {
    const zip = patched((z, v, c) => v.setUint32(c + 42, z.length - 10, true));
    expect(() => zipRisk(zip)).not.toThrow();
    expect(zipRisk(zip)).toBe("unreadableArchive");
  });

  it("Extra-Feld des Local Header ragt ins Central Directory", () => {
    // Local Header 30 + 12 (Name) Bytes, dann 1 Byte Daten: das Verzeichnis beginnt bei 43.
    // Ein Extra-Feld von 5 Bytes endet bei 47, im Verzeichnis, aber vor dem Dateiende.
    const zip = patched((_z, v) => v.setUint16(28, 5, true));
    expect(zipRisk(zip)).toBe("unreadableArchive");
  });

  it("abweichender Name im ersten von zwei Einträgen", () => {
    const d = enc("%PDF-1.4");
    const l1 = local(enc("Angebot.pdf"), d);
    const l2 = local(enc("Rechnung.pdf"), d);
    const cd = concat(
      central(enc("Aufmass.pdf"), d, 0),
      central(enc("Rechnung.pdf"), d, l1.length),
    );
    const zip = concat(l1, l2, cd, endRecord(2, cd.length, l1.length + l2.length));
    expect(zipRisk(zip)).toBe("namesDiffer");
  });

  it("Name lokal mit NUL-Byte: Rechnung.exe\\0.pdf, zentral Rechnung.pdf", () => {
    const n = enc("Rechnung.exe\0.pdf");
    const c = enc("Rechnung.pdfxxxxx");
    const l = local(n, enc("MZ"));
    const cd = central(c, enc("MZ"), 0);
    expect(zipRisk(concat(l, cd, endRecord(1, cd.length, l.length)))).not.toBeNull();
  });

  it("Name lokal hinter dem NUL-Byte länger: Rechnung.pdf\\0.exe, zentral Rechnung.pdf", () => {
    // Bis zum NUL-Byte gleich; ein Entpacker, der dort nicht aufhört, liest lokal mehr.
    const d = enc("MZ");
    const l = local(enc("Rechnung.pdf\0.exe"), d);
    const cd = central(enc("Rechnung.pdf"), d, 0);
    expect(zipRisk(concat(l, cd, endRecord(1, cd.length, l.length)))).toBe("namesDiffer");
  });

  it("Richtungszeichen nur mit Bit 11 des Local Header lesbar (APPNOTE 4.4.4)", () => {
    // Dieselben Bytes lokal und zentral: E2 80 AE ist als UTF-8 U+202E, ohne Bit 11 nicht.
    const name = enc("Rechnung‮gpj.pdf");
    const d = enc("%PDF-1.4");
    const l = local(name, d);
    u16(new DataView(l.buffer), 6, 0x0800);
    const cd = central(name, d, 0);
    expect(zipRisk(concat(l, cd, endRecord(1, cd.length, l.length)))).not.toBeNull();
  });

  // Ein Anhang von gut 100 KB: 1000 Einträge im Verzeichnis zeigen auf denselben Local Header,
  // dessen Extra-Feld (64 KB) voller Unicode-Path-Felder mit je eigenem Namen steckt. Jeder
  // Eintrag liest es erneut; der Tab rechnet Sekunden und belegt Hunderte MB (10 000 Einträge:
  // 47 s, 6 GB). Kein Entpacker legt Einträge übereinander (Python: "Overlapped entries").
  it("alle Einträge zeigen auf denselben Local Header mit großem Extra-Feld", () => {
    const fields: number[] = [];
    for (let i = 0; fields.length + 12 <= 0xffff; i++)
      fields.push(0x75, 0x70, 8, 0, 1, 0, 0, 0, 0, ...enc(i.toString(36).padStart(3, "0")));
    const extra = Uint8Array.from(fields);
    const name = enc("a.pdf");
    const l = local(name, new Uint8Array());
    const header = concat(l.subarray(0, 30 + name.length), extra);
    new DataView(header.buffer).setUint16(28, extra.length, true);
    const entries = Array.from({ length: 1000 }, () => central(name, new Uint8Array(), 0));
    const cd = concat(...entries);
    const zip = concat(header, cd, endRecord(entries.length, cd.length, header.length));
    const started = performance.now();
    expect(zipRisk(zip)).toBe("unreadableArchive");
    expect(performance.now() - started).toBeLessThan(500);
  });
});
