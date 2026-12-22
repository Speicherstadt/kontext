// @vitest-environment node
import { describe, expect, it } from "vitest";
import { dangerousContent, fitsExtension } from "./file-signature";

const bytes = (...parts: (string | number[])[]) =>
  new Uint8Array(
    parts.flatMap((part) =>
      typeof part === "string" ? [...part].map((c) => c.charCodeAt(0)) : part,
    ),
  );

/** A Windows program: "MZ", the offset of "PE\0\0" at 0x3c (PE Format, MS-DOS stub). */
const program = (peAt = 0x80, length = 0x200) => {
  const head = new Uint8Array(length);
  head.set(bytes("MZ"));
  new DataView(head.buffer).setUint32(0x3c, peAt, true);
  if (peAt + 4 <= length) head.set(bytes("PE", [0, 0]), peAt);
  return head;
};

describe("dangerousContent", () => {
  it("knows a Windows program by MZ and the PE signature behind 0x3c", () => {
    expect(dangerousContent(program())).toBe("program");
    expect(dangerousContent(program(0x40))).toBe("program");
  });

  it("does not take a mere MZ or a PE offset outside the bytes for a program", () => {
    expect(dangerousContent(bytes("MZ-Bericht 2026"))).toBeNull();
    expect(dangerousContent(program(0x1000))).toBeNull();
    expect(dangerousContent(program(0xffff_fffe))).toBeNull();
    const noPe = program();
    noPe.set(bytes("NE", [0, 0]), 0x80);
    expect(dangerousContent(noPe)).toBeNull();
  });

  it("knows HTML by the patterns of MIME Sniffing §7.1, after leading whitespace", () => {
    expect(dangerousContent(bytes("<!DOCTYPE html>"))).toBe("webpage");
    expect(dangerousContent(bytes("<html>"))).toBe("webpage");
    expect(dangerousContent(bytes(" \r\n\t\f<ScRiPt src=x>"))).toBe("webpage");
    expect(dangerousContent(bytes("<a href=x>"))).toBe("webpage");
    expect(dangerousContent(bytes("<!-- x -->"))).toBe("webpage");
    expect(dangerousContent(bytes("<iframe "))).toBe("webpage");
  });

  it("needs the tag to end where the pattern does", () => {
    expect(dangerousContent(bytes("<htmlx>"))).toBeNull();
    expect(dangerousContent(bytes("<abbr>"))).toBeNull();
    expect(dangerousContent(bytes("<html"))).toBeNull();
    expect(dangerousContent(bytes("Text mit <html> in der Mitte"))).toBeNull();
    expect(dangerousContent(bytes("Name;Betrag\nMüller;12"))).toBeNull();
    expect(dangerousContent(new Uint8Array())).toBeNull();
  });
});

describe("fitsExtension", () => {
  it("finds %PDF- anywhere in the first 1024 bytes", () => {
    expect(fitsExtension("pdf", bytes("%PDF-1.7\n"))).toBe(true);
    expect(fitsExtension("pdf", bytes("x".repeat(1019), "%PDF-"))).toBe(true);
    expect(fitsExtension("pdf", bytes("x".repeat(1020), "%PDF-"))).toBe(false);
    expect(fitsExtension("pdf", bytes("%PDF"))).toBe(false);
  });

  it("knows PNG, JPEG and GIF", () => {
    expect(fitsExtension("png", bytes([0x89], "PNG\r\n", [0x1a], "\n"))).toBe(true);
    expect(fitsExtension("jpg", bytes([0xff, 0xd8, 0xff, 0xe0]))).toBe(true);
    expect(fitsExtension("jpeg", bytes([0xff, 0xd8, 0xff, 0xdb]))).toBe(true);
    expect(fitsExtension("gif", bytes("GIF89a"))).toBe(true);
    expect(fitsExtension("png", bytes("GIF89a"))).toBe(false);
    expect(fitsExtension("jpg", bytes("%PDF-1.4"))).toBe(false);
  });

  it("wants a local file header for ZIP and Office Open XML", () => {
    for (const extension of ["zip", "docx", "xlsx", "pptx"]) {
      expect(fitsExtension(extension, bytes("PK", [3, 4, 20, 0]))).toBe(true);
      expect(fitsExtension(extension, bytes("PK", [5, 6]))).toBe(false);
    }
  });

  it("has nothing to say about extensions without a signature", () => {
    expect(fitsExtension("txt", bytes("Hallo"))).toBeNull();
    expect(fitsExtension("csv", bytes("a;b"))).toBeNull();
    expect(fitsExtension("doc", bytes("x"))).toBeNull();
  });

  it("kennt nur die eigenen Endungen: Was jedes Objekt erbt, hat keine Signatur", () => {
    for (const extension of ["constructor", "__proto__", "toString", "valueOf"]) {
      expect(fitsExtension(extension, bytes("%PDF-1.7"))).toBeNull();
    }
  });
});
