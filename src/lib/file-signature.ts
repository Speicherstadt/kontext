/**
 * What the first bytes of a file show, for attachments whose declared type says nothing
 * (application/octet-stream and the like, see risky-attachment.ts). Stalwart compares the first
 * bytes only with a concrete declared type and skips octet-stream (MIME_GOOD/MIME_BAD,
 * crates/spam-filter/src/analysis/mime.rs); here they stand in for the missing type.
 */

import { lookup } from "./lookup";
import { sniffRaster } from "./safe-blob";

/** How many bytes the check reads: the PDF header may sit anywhere in them (see below). */
export const HEAD_LENGTH = 1024;

const startsWith = (bytes: Uint8Array, at: number, text: string) =>
  at + text.length <= bytes.length && [...text].every((c, i) => bytes[at + i] === c.charCodeAt(0));

/**
 * A Windows program: "MZ" and, at the offset stored at 0x3c, the signature "PE\0\0"
 * (PE Format, "MS-DOS Stub (Image Only)" and "Signature (Image Only)", learn.microsoft.com).
 * "MZ" alone also begins plain text ("MZ-Bericht").
 */
const isWindowsProgram = (bytes: Uint8Array) => {
  if (!startsWith(bytes, 0, "MZ") || bytes.length < 0x40) return false;
  const peAt = new DataView(bytes.buffer, bytes.byteOffset, bytes.length).getUint32(0x3c, true);
  return startsWith(bytes, peAt, "PE\0\0");
};

/**
 * The HTML patterns of the WHATWG MIME Sniffing Standard, §7.1 "Identifying a resource with an
 * unknown MIME type": after leading whitespace, ignoring case, each followed by a space or ">".
 */
const HTML_TAGS = [
  "<!DOCTYPE HTML",
  "<HTML",
  "<HEAD",
  "<SCRIPT",
  "<IFRAME",
  "<H1",
  "<DIV",
  "<FONT",
  "<TABLE",
  "<A",
  "<STYLE",
  "<TITLE",
  "<B",
  "<BODY",
  "<BR",
  "<P",
  "<!--",
];
const WHITESPACE = new Set([0x09, 0x0a, 0x0c, 0x0d, 0x20]);
const TAG_END = new Set([0x20, 0x3e]);

const isHtml = (bytes: Uint8Array) => {
  const first = bytes.findIndex((byte) => !WHITESPACE.has(byte));
  const at = first === -1 ? bytes.length : first;
  const upper = (from: number, length: number) =>
    String.fromCharCode(...bytes.subarray(from, from + length)).toUpperCase();
  return HTML_TAGS.some(
    (tag) => upper(at, tag.length) === tag && TAG_END.has(bytes[at + tag.length] ?? -1),
  );
};

/** A program or a web page, whatever the name says. */
export const dangerousContent = (bytes: Uint8Array): "program" | "webpage" | null => {
  if (isWindowsProgram(bytes)) return "program";
  return isHtml(bytes) ? "webpage" : null;
};

/** "%PDF-" (ISO 32000-1 §7.5.2), anywhere in the first 1024 bytes as Acrobat accepts it
 * (PDF Reference 1.7, Appendix H, note 13). */
const isPdf = (bytes: Uint8Array) => {
  const starts = Math.max(0, Math.min(bytes.length, HEAD_LENGTH) - 4);
  return Array.from({ length: starts }, (_, at) => at).some((at) => startsWith(bytes, at, "%PDF-"));
};

/** A local file header, "PK\3\4" (APPNOTE.TXT 4.3.7); DOCX, XLSX and PPTX are ZIP files. */
const hasLocalFileHeader = (bytes: Uint8Array) => startsWith(bytes, 0, "PK\x03\x04");

/** The header of a compound file (MS-CFB §2.2). */
const CFB = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
const isCompoundFile = (bytes: Uint8Array) => CFB.every((byte, i) => bytes[i] === byte);

/** DOCX, XLSX or PPTX: a ZIP file, or with a password a compound file (MS-OFFCRYPTO §2.3.4). */
const isOfficeOpenXml = (bytes: Uint8Array) => hasLocalFileHeader(bytes) || isCompoundFile(bytes);

const raster = (type: string) => (bytes: Uint8Array) => sniffRaster(bytes) === type;

const SIGNATURES: Record<string, (bytes: Uint8Array) => boolean> = {
  pdf: isPdf,
  png: raster("image/png"),
  jpg: raster("image/jpeg"),
  jpeg: raster("image/jpeg"),
  gif: raster("image/gif"),
  zip: hasLocalFileHeader,
  docx: isOfficeOpenXml,
  xlsx: isOfficeOpenXml,
  pptx: isOfficeOpenXml,
};

/** Whether the first bytes fit the extension; null where it has no signature (txt, csv …). */
export const fitsExtension = (extension: string, bytes: Uint8Array): boolean | null =>
  lookup(SIGNATURES, extension)?.(bytes) ?? null;
