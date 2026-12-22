/**
 * The company logo in Stalwart (Enterprise, `x:Branding`, `logo`): Stalwart puts it into its
 * calendar mails, for every domain without a logo of its own. It takes a `data:` URI with base64,
 * a bare base64 image or an http(s) address (LogoSource::parse, sniff_media_type in
 * crates/common/src/enterprise/logo.rs of stalwartlabs/stalwart v1.2.4) and, since 1.2.4, checks
 * it when it is saved: at most 256 KiB, PNG, JPEG, WebP or SVG, an SVG without scripts or external
 * references (validate_inline_image, validate_svg in crates/common/src/enterprise/brand/image.rs).
 * Kontext uploads the file as a `data:` URI, so Stalwart needs no download, and checks size and
 * type beforehand to say what is wrong in the user's words; a refused SVG comes back with
 * Stalwart's reason.
 */

import { base64ToBytes } from "./bytes";

/** MAX_LOGO_BYTES in brand/image.rs. */
export const LOGO_MAX_BYTES = 256 * 1024;

/** The types validate_inline_image takes as a logo. */
const LOGO_TYPES = ["image/png", "image/jpeg", "image/webp", "image/svg+xml"];

/** What the file picker offers; PNG reads best in mail programs. */
export const LOGO_ACCEPT = LOGO_TYPES.join(",");

const startsWith = (bytes: Uint8Array, prefix: number[], at = 0) =>
  prefix.every((byte, index) => bytes[at + index] === byte);

const ascii = (text: string) => [...text].map((c) => c.charCodeAt(0));

const isSvg = (bytes: Uint8Array) => {
  const head = new TextDecoder().decode(bytes.subarray(0, 512)).replace(/^﻿/, "").trimStart();
  return head.slice(0, 4).toLowerCase() === "<svg" || head.startsWith("<?xml");
};

/**
 * The image type by its first bytes, as sniff_media_type does it; null for anything else. GIF and
 * ICO are still recognised, so that an older logo can be shown, but no longer taken.
 */
export const sniffLogo = (bytes: Uint8Array): string | null => {
  if (startsWith(bytes, [0x89, ...ascii("PNG\r\n\x1a\n")])) return "image/png";
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return "image/jpeg";
  if (startsWith(bytes, ascii("GIF8"))) return "image/gif";
  if (startsWith(bytes, ascii("RIFF")) && startsWith(bytes, ascii("WEBP"), 8)) return "image/webp";
  if (startsWith(bytes, [0, 0, 1, 0])) return "image/x-icon";
  if (isSvg(bytes)) return "image/svg+xml";
  return null;
};

export type LogoProblem = "format" | "size" | "type";

const decodeBase64 = (text: string): Uint8Array | null => {
  const clean = text.replace(/\s+/g, "");
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(clean)) return null;
  try {
    return base64ToBytes(clean);
  } catch {
    return null;
  }
};

/**
 * A `data:…;base64,…` URI as Stalwart would take it: the image type by its content (a file's
 * own claim does not count), the URI rebuilt with it. Or what is wrong with it.
 */
export const checkLogo = (
  uri: string,
): { ok: true; uri: string; type: string } | { ok: false; problem: LogoProblem } => {
  const match = /^data:([^,]*);base64,(.*)$/is.exec(uri.trim());
  if (!match) return { ok: false, problem: "format" };
  if (match[2]!.length > Math.ceil(LOGO_MAX_BYTES / 3) * 4 + 4)
    return { ok: false, problem: "size" };
  const bytes = decodeBase64(match[2]!);
  if (!bytes) return { ok: false, problem: "format" };
  if (bytes.length > LOGO_MAX_BYTES) return { ok: false, problem: "size" };
  const type = sniffLogo(bytes);
  if (!type || !LOGO_TYPES.includes(type)) return { ok: false, problem: "type" };
  return { ok: true, uri: `data:${type};base64,${match[2]!.replace(/\s+/g, "")}`, type };
};

/** What an `<img>` can show of Stalwart's value: a data URI or a web address; else nothing. */
export const logoSource = (logo: string | null): string | null => {
  const value = logo?.trim() ?? "";
  if (/^data:image\//i.test(value) || /^https?:\/\//i.test(value)) return value;
  if (!value) return null;
  // The first 510 bytes are enough to tell the type.
  const bytes = decodeBase64(value.replace(/\s+/g, "").slice(0, 680));
  const type = bytes ? sniffLogo(bytes) : null;
  return type ? `data:${type};base64,${value.replace(/\s+/g, "")}` : null;
};
