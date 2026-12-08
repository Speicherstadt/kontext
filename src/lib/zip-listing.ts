/**
 * The table of contents of a ZIP file, read without unpacking anything: the central directory
 * (APPNOTE.TXT 4.3.12) lies uncompressed at the end, found through its end record (4.3.16).
 * Enough to see the names inside and whether an entry is encrypted (general purpose bit 0,
 * 4.4.4), which is what the warning about risky attachments needs (risky-attachment.ts).
 *
 * The file comes from a stranger, so every offset is checked against its length, the entries
 * must fill the central directory exactly and their number is capped; whatever does not add up is
 * "unreadable", never an exception. A name is read the way unpackers read it: up to a NUL byte,
 * and the Info-ZIP Unicode Path (APPNOTE 4.6.9) counts as an entry of its own. ZIP64
 * (4.3.14) is not read: a mail is far too small for it, and an archive that claims it anyway is
 * unreadable here.
 */

export type ZipListing =
  | { ok: true; entries: { name: string; encrypted: boolean }[] }
  | { ok: false };

/** More entries than any attachment one would send by hand; a bomb of tiny files is not read. */
export const MAX_ZIP_ENTRIES = 10_000;

const END_SIGNATURE = 0x06054b50;
const ENTRY_SIGNATURE = 0x02014b50;
const END_SIZE = 22;
const ENTRY_SIZE = 46;
/** The end record may be followed by a comment of up to 65,535 bytes. */
const MAX_COMMENT = 0xffff;
const ENCRYPTED = 0x0001;
const UNICODE_PATH = 0x7075;
const UTF8_NAMES = 0x0800;

const UNREADABLE: ZipListing = { ok: false };

/** Where the end record starts: searched backwards, as its comment has no fixed length. */
const findEnd = (view: DataView): number => {
  const last = view.byteLength - END_SIZE;
  for (let at = last; at >= Math.max(0, last - MAX_COMMENT); at--) {
    if (view.getUint32(at, true) === END_SIGNATURE) return at;
  }
  return -1;
};

const utf8 = new TextDecoder("utf-8");
/** Names without bit 11 are CP437; for their extensions Latin-1 reads the same ASCII. */
const latin1 = new TextDecoder("latin1");

/** Up to a NUL byte: Python's zipfile and Info-ZIP's unzip stop there ("a.exe\0.pdf"). */
const beforeNul = (name: string) => name.split("\0")[0] ?? "";

/** The names in Info-ZIP Unicode Path fields (version 1, CRC, UTF-8 name) of an extra field. */
const unicodePaths = (extra: Uint8Array): string[] => {
  const view = new DataView(extra.buffer, extra.byteOffset, extra.byteLength);
  const names: string[] = [];
  for (let at = 0; at + 4 <= extra.length; ) {
    const id = view.getUint16(at, true);
    const size = view.getUint16(at + 2, true);
    const data = extra.subarray(at + 4, at + 4 + size);
    if (id === UNICODE_PATH && data.length > 5 && data[0] === 1)
      names.push(beforeNul(utf8.decode(data.subarray(5))));
    at += 4 + size;
  }
  return names;
};

export const listZip = (bytes: Uint8Array): ZipListing => {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const end = findEnd(view);
  if (end < 0) return UNREADABLE;
  const count = view.getUint16(end + 10, true);
  const size = view.getUint32(end + 12, true);
  const start = view.getUint32(end + 16, true);
  // The directory ends where the end record begins: unzip and Python read it back from there, so
  // bytes in between would show them other entries than these.
  if (count > MAX_ZIP_ENTRIES || start + size !== end) return UNREADABLE;
  const entries: { name: string; encrypted: boolean }[] = [];
  let at = start;
  for (let index = 0; index < count; index++) {
    if (at + ENTRY_SIZE > end || view.getUint32(at, true) !== ENTRY_SIGNATURE) return UNREADABLE;
    const flags = view.getUint16(at + 8, true);
    const nameLength = view.getUint16(at + 28, true);
    const extraLength = view.getUint16(at + 30, true);
    const commentLength = view.getUint16(at + 32, true);
    const next = at + ENTRY_SIZE + nameLength + extraLength + commentLength;
    if (next > end) return UNREADABLE;
    const nameEnd = at + ENTRY_SIZE + nameLength;
    const name = (flags & UTF8_NAMES ? utf8 : latin1).decode(
      bytes.subarray(at + ENTRY_SIZE, nameEnd),
    );
    const encrypted = (flags & ENCRYPTED) !== 0;
    for (const each of [
      beforeNul(name),
      ...unicodePaths(bytes.subarray(nameEnd, nameEnd + extraLength)),
    ])
      entries.push({ name: each, encrypted });
    at = next;
  }
  // Fewer entries claimed than the directory holds would hide the rest; unzip lists them all.
  return at === start + size ? { ok: true, entries } : UNREADABLE;
};
