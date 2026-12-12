/**
 * The table of contents of a ZIP file, read without unpacking anything: the central directory
 * (APPNOTE.TXT 4.3.12) lies uncompressed at the end, found through its end record (4.3.16).
 * Enough to see the names inside and whether an entry is encrypted (general purpose bit 0,
 * 4.4.4), which is what the warning about risky attachments needs (risky-attachment.ts). Each
 * entry's local file header (4.3.7), found through its "relative offset of local header"
 * (4.4.16), is read too: unpackers that read the archive as a stream from the front take the name
 * from there, so it counts as well, and a local name that differs from the central one is
 * reported (Python's zipfile refuses such an entry: "File name in directory … and header …
 * differ").
 *
 * The file comes from a stranger, so every offset is checked against its length, the entries
 * must fill the central directory exactly and their number is capped; whatever does not add up is
 * "unreadable", never an exception. A name is read the way unpackers read it: up to a NUL byte,
 * and the Info-ZIP Unicode Path (APPNOTE 4.6.9) counts as an entry of its own. ZIP64
 * (4.3.14) is not read: a mail is far too small for it, and an archive that claims it anyway is
 * unreadable here.
 */

export type ZipListing =
  | { ok: true; entries: { name: string; encrypted: boolean }[]; namesDiffer: boolean }
  | { ok: false };

/** More entries than any attachment one would send by hand; a bomb of tiny files is not read. */
export const MAX_ZIP_ENTRIES = 10_000;

const END_SIGNATURE = 0x06054b50;
const ENTRY_SIGNATURE = 0x02014b50;
const LOCAL_SIGNATURE = 0x04034b50;
const LOCAL_SIZE = 30;
const END_SIZE = 22;
const ENTRY_SIZE = 46;
/** The end record may be followed by a comment of up to 65,535 bytes. */
const MAX_COMMENT = 0xffff;
const ENCRYPTED = 0x0001;
const UNICODE_PATH = 0x7075;
/** Ein Extra-Feld beginnt mit seiner Header-ID und seiner Größe, je zwei Bytes (APPNOTE 4.5.1). */
const FIELD_HEAD = 4;
const UTF8_NAMES = 0x0800;

const UNREADABLE: ZipListing = { ok: false };

/** Where the end record starts: searched backwards, as its comment has no fixed length. */
const findEnd = (view: DataView): number => {
  const last = view.byteLength - END_SIZE;
  const first = Math.max(0, last - MAX_COMMENT);
  const candidates = Array.from(
    { length: Math.max(0, last - first + 1) },
    (_, back) => last - back,
  );
  return candidates.find((at) => view.getUint32(at, true) === END_SIGNATURE) ?? -1;
};

const utf8 = new TextDecoder("utf-8");
/** Names without bit 11 are CP437; for their extensions Latin-1 reads the same ASCII. */
const latin1 = new TextDecoder("latin1");

/** Up to a NUL byte: Python's zipfile and Info-ZIP's unzip stop there ("a.exe\0.pdf"). */
const beforeNul = (name: string) => name.split("\0")[0] ?? "";

/** The names in Info-ZIP Unicode Path fields (version 1, CRC, UTF-8 name) of an extra field. */
const unicodePaths = (extra: Uint8Array): string[] => {
  const view = new DataView(extra.buffer, extra.byteOffset, extra.byteLength);
  // Jedes Feld hat einen Kopf von vier Bytes: mehr Felder, als so hineinpassen, gibt es nicht.
  const mostFields = Array.from({ length: Math.floor(extra.length / FIELD_HEAD) });
  const read = (at: number, names: string[]) => {
    if (at + FIELD_HEAD > extra.length) return { at, names };
    const id = view.getUint16(at, true);
    const size = view.getUint16(at + 2, true);
    const data = extra.subarray(at + FIELD_HEAD, at + FIELD_HEAD + size);
    if (id === UNICODE_PATH && data.length > 5 && data[0] === 1)
      names.push(beforeNul(utf8.decode(data.subarray(5))));
    return { at: at + FIELD_HEAD + size, names };
  };
  return mostFields.reduce<{ at: number; names: string[] }>(({ at, names }) => read(at, names), {
    at: 0,
    names: [],
  }).names;
};

/** A header's name as unpackers read it, plus the names in its Unicode Path fields. */
const namesOf = (flags: number, name: Uint8Array, extra: Uint8Array) => {
  const raw = (flags & UTF8_NAMES ? utf8 : latin1).decode(name);
  return { raw, names: [beforeNul(raw), ...unicodePaths(extra)] };
};

/**
 * The local file header at `at` (APPNOTE 4.3.7): signature, flags at byte 6, then the name's
 * length at byte 26, the extra field's at 28 and the name from 30. It lies before the central
 * directory (`limit`); null when it does not.
 */
const readLocal = (bytes: Uint8Array, view: DataView, at: number, limit: number) => {
  if (at + LOCAL_SIZE > limit || view.getUint32(at, true) !== LOCAL_SIGNATURE) return null;
  const nameEnd = at + LOCAL_SIZE + view.getUint16(at + 26, true);
  const extraEnd = nameEnd + view.getUint16(at + 28, true);
  if (extraEnd > limit) return null;
  return {
    length: extraEnd - at,
    flags: view.getUint16(at + 6, true),
    name: bytes.subarray(at + LOCAL_SIZE, nameEnd),
    extra: bytes.subarray(nameEnd, extraEnd),
  };
};

/** Where the next entry of the directory starts, and what the entries so far added up to. */
type EntryState = { at: number; localBytes: number; namesDiffer: boolean };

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
  // Each entry has a local header of its own before the directory, so together they fit there.
  // Entries that share or overlap one would have it read again and again: a small file with many
  // entries on one header of 64 KB costs seconds and gigabytes.
  const read = (state: EntryState | null): EntryState | null => {
    if (!state) return null;
    const { at, localBytes, namesDiffer } = state;
    if (at + ENTRY_SIZE > end || view.getUint32(at, true) !== ENTRY_SIGNATURE) return null;
    const flags = view.getUint16(at + 8, true);
    const nameLength = view.getUint16(at + 28, true);
    const extraLength = view.getUint16(at + 30, true);
    const commentLength = view.getUint16(at + 32, true);
    const next = at + ENTRY_SIZE + nameLength + extraLength + commentLength;
    if (next > end) return null;
    const nameEnd = at + ENTRY_SIZE + nameLength;
    const central = namesOf(
      flags,
      bytes.subarray(at + ENTRY_SIZE, nameEnd),
      bytes.subarray(nameEnd, nameEnd + extraLength),
    );
    const header = readLocal(bytes, view, view.getUint32(at + 42, true), start);
    if (!header || localBytes + header.length > start) return null;
    const local = namesOf(header.flags, header.name, header.extra);
    const encrypted = (flags & ENCRYPTED) !== 0;
    for (const name of new Set([...central.names, ...local.names]))
      entries.push({ name, encrypted });
    return {
      at: next,
      localBytes: localBytes + header.length,
      namesDiffer: namesDiffer || local.raw !== central.raw,
    };
  };
  const last = Array.from({ length: count }).reduce<EntryState | null>((state) => read(state), {
    at: start,
    localBytes: 0,
    namesDiffer: false,
  });
  // Fewer entries claimed than the directory holds would hide the rest; unzip lists them all.
  return last && last.at === start + size
    ? { ok: true, entries, namesDiffer: last.namesDiffer }
    : UNREADABLE;
};
