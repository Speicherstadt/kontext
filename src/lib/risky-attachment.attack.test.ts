// @vitest-environment node
// Angriffe auf die Warnung: präparierte ZIP-Dateien und Namen, die Entpacker anders lesen.
import { describe, expect, it } from "vitest";
import { fileRisk, zipRisk } from "./risky-attachment";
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
