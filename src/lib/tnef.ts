/**
 * The files inside a winmail.dat (TNEF, application/ms-tnef), which old Outlook versions send
 * instead of attachments: [MS-OXTNEF] 2.1.3. A TNEF stream is a signature and a run of
 * attributes; an attachment begins with attAttachRendData and has its bytes in attAttachData (or
 * in PidTagAttachDataBinary), its short name in attAttachTitle and its long name and type among
 * its MAPI properties (attAttachment). Embedded Outlook items are left out. Pure; a broken stream gives null.
 */

export type TnefFile = { name: string; type: string; data: Uint8Array };

const SIGNATURE = 0x223e9f78;
const LEVEL_ATTACHMENT = 0x02;
const ATT_ATTACH_REND_DATA = 0x00069002;
const ATT_ATTACH_TITLE = 0x00018010;
const ATT_ATTACH_DATA = 0x0006800f;
const ATT_ATTACHMENT = 0x00069005;
const ATT_OEM_CODEPAGE = 0x00069007;

/** MAPI property ids ([MS-OXPROPS]) and types ([MS-OXCDATA] 2.11.1). */
const PR_ATTACH_LONG_FILENAME = 0x3707;
const PR_ATTACH_MIME_TAG = 0x370e;
const PR_ATTACH_METHOD = 0x3705;
/** PidTagAttachDataBinary: some writers put the bytes here rather than in attAttachData. */
const PR_ATTACH_DATA_BIN = 0x3701;
const PT_BINARY = 0x0102;
const ATTACH_EMBEDDED_MSG = 5;
const MULTI = 0x1000;
const FIXED_SIZE: Record<number, number> = {
  2: 2, // PT_SHORT
  3: 4, // PT_LONG
  4: 4, // PT_FLOAT
  5: 8, // PT_DOUBLE
  6: 8, // PT_CURRENCY
  7: 8, // PT_APPTIME
  10: 4, // PT_ERROR
  11: 2, // PT_BOOLEAN
  20: 8, // PT_I8
  64: 8, // PT_SYSTIME
  72: 16, // PT_CLSID
};
const PT_STRING8 = 0x001e;
const PT_UNICODE = 0x001f;
const VARIABLE = new Set([PT_STRING8, PT_UNICODE, 0x0102, 0x000d]);

const padded = (size: number) => size + ((4 - (size % 4)) % 4);

/** Die Bytes und ihre Sicht; wo gelesen wird, trägt der Aufrufer von Schritt zu Schritt. */
type Source = { bytes: Uint8Array; view: DataView };
const sourceOf = (bytes: Uint8Array): Source => ({
  bytes,
  view: new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength),
});

/** Wo `size` Bytes ab `at` enden; wirft, wenn das hinter dem Ende der Bytes liegt. */
const endOf = ({ bytes }: Source, at: number, size: number) => {
  if (size < 0 || at + size > bytes.length) throw new RangeError("TNEF ends early");
  return at + size;
};
const u8 = (source: Source, at: number) => source.view.getUint8(endOf(source, at, 1) - 1);
const u16 = (source: Source, at: number) => source.view.getUint16(endOf(source, at, 2) - 2, true);
const u32 = (source: Source, at: number) => source.view.getUint32(endOf(source, at, 4) - 4, true);
const slice = (source: Source, at: number, size: number) =>
  source.bytes.subarray(at, endOf(source, at, size));

/**
 * Wendet `step` genau `count` Mal nacheinander auf den Stand an, für Schleifen, deren Länge erst
 * beim Lesen feststeht. Halbiert statt einzeln zu zählen: so reicht die Rekursion nur
 * log2(count) tief, und keine Folge dieser Länge wird angelegt. `count` ist immer durch die
 * Länge der Daten begrenzt, nie nur durch eine Angabe darin.
 */
const repeat = <T>(count: number, start: T, step: (state: T) => T): T => {
  if (count <= 1) return count === 1 ? step(start) : start;
  const half = Math.floor(count / 2);
  return repeat(count - half, repeat(half, start, step), step);
};

const WINDOWS_1252 = 1252;
/** Code pages the Encoding Standard knows under another name than windows-<number>. */
const ENCODINGS: Record<number, string> = {
  866: "ibm866",
  932: "shift_jis",
  936: "gbk",
  949: "euc-kr",
  950: "big5",
  20866: "koi8-r",
  28591: "iso-8859-1",
  65001: "utf-8",
};

/** The decoder for the code page of attOemCodepage; windows-1252 for one a browser lacks. */
const decoderFor = (codepage: number): TextDecoder => {
  try {
    return new TextDecoder(ENCODINGS[codepage] ?? `windows-${codepage}`);
  } catch {
    return new TextDecoder(`windows-${WINDOWS_1252}`);
  }
};

const utf16 = new TextDecoder("utf-16le");

/** A string without the zero bytes it ends with; 8-bit strings in the stream's code page. */
const text = (data: Uint8Array, type: number, ansi: TextDecoder) =>
  (type === PT_UNICODE ? utf16 : ansi).decode(data).replace(/\0+$/, "");

type Property = { id: number; type: number; values: (Uint8Array | number)[] };
type Values = { values: (Uint8Array | number)[]; next: number };

/** Kürzer ist keine Eigenschaft (Typ, Id, vier Bytes Wert oder Anzahl) und kein Wert. */
const MIN_PROPERTY = 8;
const MIN_VALUE = 4;

/** Wirft, wenn `count` Stücke von mindestens `size` Bytes ab `at` nicht mehr hineinpassen. */
const fits = (source: Source, at: number, count: number, size: number) =>
  endOf(source, at, count * size);

/**
 * Wo der Name einer benannten Eigenschaft endet: ihre GUID, dann eine Zahl oder ein Name, dessen
 * Länge auf vier Bytes aufgefüllt ist.
 */
const afterName = (source: Source, at: number) =>
  u32(source, at + 16) === 0
    ? endOf(source, at + 20, 4)
    : endOf(source, at + 24, padded(u32(source, at + 20)));

const fixedValues = (source: Source, at: number, times: number, type: number): Values => {
  if (times === 0) return { values: [], next: at };
  const size = FIXED_SIZE[type];
  if (size === undefined) throw new RangeError(`unknown MAPI type ${type}`);
  const next = fits(source, at, times, padded(size));
  const values = Array.from({ length: times }, (_, n) => {
    const from = at + n * padded(size);
    return size === 4 ? u32(source, from) : slice(source, from, size);
  });
  return { values, next };
};

/** Jeder Wert mit seiner Größe davor, auf vier Bytes aufgefüllt. */
const variableValues = (source: Source, at: number, times: number): Values => {
  fits(source, at, times, MIN_VALUE);
  return repeat<Values>(times, { values: [], next: at }, ({ values, next }) => {
    const size = u32(source, next);
    values.push(slice(source, next + 4, size));
    return { values, next: endOf(source, next + 4, padded(size)) };
  });
};

const propertyAt = (source: Source, at: number): { property: Property; next: number } => {
  const fullType = u16(source, at);
  const id = u16(source, at + 2);
  const start = id >= 0x8000 ? afterName(source, at + 4) : at + 4;
  const type = fullType & ~MULTI;
  const multi = (fullType & MULTI) !== 0 || VARIABLE.has(type);
  const times = multi ? u32(source, start) : 1;
  const first = multi ? start + 4 : start;
  const { values, next } = VARIABLE.has(type)
    ? variableValues(source, first, times)
    : fixedValues(source, first, times, type);
  return { property: { id, type, values }, next };
};

/** The MAPI properties of an attribute ([MS-OXTNEF] 2.1.3.4). */
const mapiProperties = (data: Uint8Array): Property[] => {
  const source = sourceOf(data);
  const count = u32(source, 0);
  fits(source, 4, count, MIN_PROPERTY);
  return repeat<{ at: number; properties: Property[] }>(
    count,
    { at: 4, properties: [] },
    ({ at, properties }) => {
      const { property, next } = propertyAt(source, at);
      properties.push(property);
      return { at: next, properties };
    },
  ).properties;
};

type Found = {
  title?: string;
  longName?: string;
  mime?: string;
  data?: Uint8Array;
  embedded?: boolean;
};

const fileOf = (attachment: Found): TnefFile | null =>
  attachment.data && !attachment.embedded
    ? {
        name: attachment.longName || attachment.title || "anhang",
        type: attachment.mime || "application/octet-stream",
        data: attachment.data,
      }
    : null;

export const isTnef = (type: string, name: string | null): boolean =>
  /^application\/(vnd\.)?ms-tnef$/i.test(type) || /^winmail\.dat$/i.test(name ?? "");

const withProperty = (found: Found, { id, type, values }: Property, ansi: TextDecoder): Found => {
  const [value] = values;
  if (id === PR_ATTACH_LONG_FILENAME && value instanceof Uint8Array) {
    return { ...found, longName: text(value, type, ansi) };
  }
  if (id === PR_ATTACH_MIME_TAG && value instanceof Uint8Array) {
    return { ...found, mime: text(value, type, ansi) };
  }
  if (id === PR_ATTACH_METHOD) return { ...found, embedded: value === ATTACH_EMBEDDED_MSG };
  if (id === PR_ATTACH_DATA_BIN && type === PT_BINARY && value instanceof Uint8Array) {
    return { ...found, data: found.data ?? value };
  }
  return found;
};

/** Der Anhang nach einem weiteren seiner Attribute. */
const withAttribute = (
  found: Found,
  attribute: number,
  data: Uint8Array,
  ansi: TextDecoder,
): Found => {
  if (attribute === ATT_ATTACH_TITLE) return { ...found, title: text(data, PT_STRING8, ansi) };
  if (attribute === ATT_ATTACH_DATA) return { ...found, data };
  if (attribute !== ATT_ATTACHMENT) return found;
  return mapiProperties(data).reduce((next, property) => withProperty(next, property, ansi), found);
};

/** Ebene, Id, Länge, Daten und Prüfsumme eines Attributs ([MS-OXTNEF] 2.1.3.2). */
const ATTRIBUTE_FRAME = 11;
/** Die Signatur und der Legacy-Schlüssel vor dem ersten Attribut. */
const HEADER = 6;

/**
 * Wo das nächste Attribut beginnt und was bisher gefunden ist: `finished` wächst nur, `current`
 * ist der Anhang, zu dem die folgenden Attribute gehören.
 */
type Scan = { at: number; ansi: TextDecoder; finished: Found[]; current: Found | undefined };

const scanned = (source: Source, scan: Scan): Scan => {
  const { at, finished, current } = scan;
  if (at >= source.bytes.length) return scan;
  const level = u8(source, at);
  const attribute = u32(source, at + 1);
  const data = slice(source, at + 9, u32(source, at + 5));
  const next = endOf(source, at + 9 + data.length, 2); // die Prüfsumme
  const ansi = attribute === ATT_OEM_CODEPAGE ? decoderFor(u32(sourceOf(data), 0)) : scan.ansi;
  if (level !== LEVEL_ATTACHMENT) return { ...scan, at: next, ansi };
  if (attribute === ATT_ATTACH_REND_DATA) {
    if (current) finished.push(current);
    return { at: next, ansi, finished, current: {} };
  }
  return {
    at: next,
    ansi,
    finished,
    current: current && withAttribute(current, attribute, data, ansi),
  };
};

export const tnefFiles = (bytes: Uint8Array): TnefFile[] | null => {
  try {
    const source = sourceOf(bytes);
    if (u32(source, 0) !== SIGNATURE) return null;
    u16(source, 4); // der Legacy-Schlüssel
    const start: Scan = {
      at: HEADER,
      ansi: decoderFor(WINDOWS_1252),
      finished: [],
      current: undefined,
    };
    // Kein Attribut ist kürzer als sein Rahmen; ein Schritt mehr trifft auf einen abgebrochenen.
    const { finished, current } = repeat(
      Math.floor(bytes.length / ATTRIBUTE_FRAME) + 1,
      start,
      (scan) => scanned(source, scan),
    );
    return finished
      .concat(current ?? [])
      .map(fileOf)
      .filter((file): file is TnefFile => file !== null);
  } catch {
    return null;
  }
};
