/**
 * The files inside a winmail.dat (TNEF, application/ms-tnef), which old Outlook versions send
 * instead of attachments: [MS-OXTNEF] 2.1.3. A TNEF stream is a signature and a run of
 * attributes; an attachment begins with attAttachRendData and has its bytes in attAttachData (or
 * in PidTagAttachDataBinary), its short name in attAttachTitle and its long name and type among
 * its MAPI properties (attAttachment). Embedded Outlook items are left out of the files, not of the
 * names (tnefNames). Pure; a broken stream gives null.
 */

export type TnefFile = { name: string; type: string; data: Uint8Array };

/**
 * So viele Dateien zeigt die Leseansicht aus einer winmail.dat; mit mehr bleibt sie selbst als
 * Anhang stehen (eigene Grenze, [MS-OXTNEF] nennt keine).
 */
export const MAX_TNEF_FILES = 200;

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
/** PidTagDisplayName: bei einem Outlook-Element sein Betreff. */
const PR_DISPLAY_NAME = 0x3001;
/** PidTagAttachFilename: der kurze Name, wie in attAttachTitle. */
const PR_ATTACH_FILENAME = 0x3704;
/**
 * Die übrigen Eigenschaften mit einem Namen der Datei: PidTagAttachFilename,
 * PidTagAttachLongFilename und PidTagAttachTransportName. Entpacker nutzen auch die anderen als den
 * langen, ytnef 2.1.2 etwa den Anzeigenamen vor attAttachTitle.
 */
const NAME_IDS = new Set([PR_ATTACH_FILENAME, PR_ATTACH_LONG_FILENAME, 0x370c]);
const PT_BINARY = 0x0102;
const PT_OBJECT = 0x000d;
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
const VARIABLE = new Set([PT_STRING8, PT_UNICODE, PT_BINARY, PT_OBJECT]);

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

/** Bis zum letzten Zeichen, das kein Nullbyte ist: ein Durchgang vom Ende her. */
const BEFORE_ZEROS = /^.*[^\0]/s;

/** A string without the zero bytes it ends with; 8-bit strings in the stream's code page. */
const text = (data: Uint8Array, type: number, ansi: TextDecoder) =>
  BEFORE_ZEROS.exec((type === PT_UNICODE ? utf16 : ansi).decode(data))?.[0] ?? "";

/**
 * Eine Eigenschaft mit ihrem ersten Wert (ohne einen: undefined). Kein Anhang liest mehr als den
 * ersten; die übrigen werden nur überschlagen, damit feststeht, wo die nächste Eigenschaft beginnt.
 */
type Property = { id: number; type: number; value: Uint8Array | number | undefined };
/** Der erste Wert einer Eigenschaft und wo ihre Werte enden. */
type FirstValue = { value: Uint8Array | number | undefined; next: number };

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

const fixedValues = (source: Source, at: number, times: number, type: number): FirstValue => {
  if (times === 0) return { value: undefined, next: at };
  const size = FIXED_SIZE[type];
  if (size === undefined) throw new RangeError(`unknown MAPI type ${type}`);
  const next = fits(source, at, times, padded(size));
  return { value: size === 4 ? u32(source, at) : slice(source, at, size), next };
};

/** Jeder Wert mit seiner Größe davor, auf vier Bytes aufgefüllt. */
const variableValues = (source: Source, at: number, times: number): FirstValue => {
  // let: wo der nächste Wert beginnt, sagt erst die Größe des vorigen.
  let next = at;
  // let: zählt die Werte; wirft, sobald einer hinter dem Ende der Bytes läge.
  for (let n = 0; n < times; n++) next = endOf(source, next + 4, padded(u32(source, next)));
  return { value: times === 0 ? undefined : slice(source, at + 4, u32(source, at)), next };
};

const propertyAt = (source: Source, at: number): { property: Property; next: number } => {
  const fullType = u16(source, at);
  const id = u16(source, at + 2);
  const start = id >= 0x8000 ? afterName(source, at + 4) : at + 4;
  const type = fullType & ~MULTI;
  const multi = (fullType & MULTI) !== 0 || VARIABLE.has(type);
  const times = multi ? u32(source, start) : 1;
  const first = multi ? start + 4 : start;
  const { value, next } = VARIABLE.has(type)
    ? variableValues(source, first, times)
    : fixedValues(source, first, times, type);
  return { property: { id, type, value }, next };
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

const withProperty = (found: Found, { id, type, value }: Property, ansi: TextDecoder): Found => {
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

/**
 * Die MAPI-Eigenschaften eines Attributs ([MS-OXTNEF] 2.1.3.4), eine nach der anderen; gesammelt
 * wird keine.
 */
function* propertiesOf(data: Uint8Array): Generator<Property> {
  const source = sourceOf(data);
  const count = u32(source, 0);
  // let: wo die nächste Eigenschaft beginnt; das steht erst fest, wenn die vorige gelesen ist.
  let at = 4;
  // let: zählt die Eigenschaften; propertyAt wirft, sobald eine hinter dem Ende der Bytes läge.
  for (let n = 0; n < count; n++) {
    const { property, next } = propertyAt(source, at);
    yield property;
    at = next;
  }
}

/** Der Anhang nach den MAPI-Eigenschaften eines Attributs. */
const withProperties = (found: Found, data: Uint8Array, ansi: TextDecoder): Found => {
  // let: der Anhang nach den Eigenschaften bis hier.
  let state = found;
  for (const property of propertiesOf(data)) state = withProperty(state, property, ansi);
  return state;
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
  return attribute === ATT_ATTACHMENT ? withProperties(found, data, ansi) : found;
};

/** Die Signatur und der Legacy-Schlüssel vor dem ersten Attribut. */
const HEADER = 6;

/** Das Attribut ab `at` und wo das nächste beginnt. */
const attributeAt = (source: Source, at: number) => {
  const level = u8(source, at);
  const attribute = u32(source, at + 1);
  const data = slice(source, at + 9, u32(source, at + 5));
  const next = endOf(source, at + 9 + data.length, 2); // die Prüfsumme
  return { level, attribute, data, next };
};

/** Der Decoder ab diesem Attribut: attOemCodepage wechselt ihn. */
const ansiAfter = (attribute: number, data: Uint8Array, ansi: TextDecoder) =>
  attribute === ATT_OEM_CODEPAGE ? decoderFor(u32(sourceOf(data), 0)) : ansi;

/**
 * Wo das nächste Attribut beginnt und was bisher gefunden ist: `finished` wächst nur, um die Datei
 * jedes Anhangs, der eine ist; `current` ist der Anhang, zu dem die folgenden Attribute gehören.
 */
type Scan = { at: number; ansi: TextDecoder; finished: TnefFile[]; current: Found | undefined };

const scanned = (source: Source, scan: Scan): Scan => {
  const { finished, current } = scan;
  const { level, attribute, data, next } = attributeAt(source, scan.at);
  const ansi = ansiAfter(attribute, data, scan.ansi);
  if (level !== LEVEL_ATTACHMENT) return { ...scan, at: next, ansi };
  if (attribute === ATT_ATTACH_REND_DATA) {
    const file = current && fileOf(current);
    if (file) finished.push(file);
    return { at: next, ansi, finished, current: {} };
  }
  return {
    at: next,
    ansi,
    finished,
    current: current && withAttribute(current, attribute, data, ansi),
  };
};

/** Der Anfang eines Stroms; wirft, wenn die Bytes keiner sind. */
const openStream = (bytes: Uint8Array): Source => {
  const source = sourceOf(bytes);
  if (u32(source, 0) !== SIGNATURE) throw new RangeError("no TNEF");
  u16(source, 4); // der Legacy-Schlüssel
  return source;
};

/** IID_IMessage: Sie steht vor dem Strom eines Outlook-Elements ([MS-OXTNEF] 2.1.3.4). */
const IID_IMESSAGE = [7, 3, 2, 0, 0, 0, 0, 0, 0xc0, 0, 0, 0, 0, 0, 0, 0x46];
const IID_LENGTH = IID_IMESSAGE.length;

/**
 * So tief ineinander liest ytnef 2.1.5 Outlook-Elemente (MAX_EMBED_DEPTH); ein tieferes speichert es
 * als Datei unter dem Anzeigenamen.
 */
const MAX_ITEM_DEPTH = 16;

/** Die Daten eines Anhangs: aus attAttachData (ohne Typ) oder aus einer Eigenschaft 0x3701. */
type AttachedData = { data: Uint8Array; type?: number };

const isStream = (bytes: Uint8Array) => bytes.length >= 4 && u32(sourceOf(bytes), 0) === SIGNATURE;

/**
 * Der Strom, den die Daten halten: in attAttachData am Anfang, in einer Eigenschaft hinter einer IID
 * oder am Anfang. Höchstens einer: Zwei, die sich überlappen, verdoppelten sich mit jeder Schicht,
 * und welchen ein Entpacker nimmt, ist offen. Beginnt an beiden Stellen einer, wirft das.
 */
const streamIn = ({ data, type }: AttachedData): Uint8Array | undefined => {
  if (type === undefined) return isStream(data) ? data : undefined;
  const found = [data.subarray(IID_LENGTH), data].filter(isStream);
  if (found.length > 1) throw new RangeError("two TNEF streams in one value");
  return found[0];
};

const isItem = ({ data, type }: AttachedData) =>
  type === PT_OBJECT &&
  IID_IMESSAGE.every((byte, at) => data[at] === byte) &&
  isStream(data.subarray(IID_LENGTH));

/**
 * Was Outlook neben einem Element in attAttachData schreibt, je nach Sprache, für Programme, die es
 * nicht kennen; dahinter steht ein NUL-Byte. In einer anderen Sprache zählt der Betreff als Name.
 */
const ITEM_NOTICES = [
  "This attachment is a MAPI 1.0 embedded message and is not supported by this mail system.",
  // i18n-ignore: Text von Outlook, nur zum Vergleich
  "Diese Anlage ist eine eingebettete Nachricht (MAPI 1.0) und wird von diesem Mail-System nicht unterstützt.",
];

const isItemNotice = ({ data, type }: AttachedData) =>
  type === undefined &&
  ITEM_NOTICES.some(
    (notice) =>
      data.length === notice.length + 1 &&
      text(data, PT_STRING8, decoderFor(WINDOWS_1252)) === notice,
  );

/**
 * Ob die Anhänge nur Outlook-Elemente sind. Dann sind ihre Anzeigenamen Betreffe („Angebot
 * example.com“); neben anderen Daten kann ein Entpacker diese unter dem Anzeigenamen ablegen.
 */
const onlyItems = (attached: AttachedData[]) =>
  attached.some(isItem) && attached.every((one) => isItem(one) || isItemNotice(one));

/**
 * Legt die Namen eines Stroms zu `names` und gibt die Ströme darin zurück. Mit `subjects` zählt der
 * Anzeigename eines Outlook-Elements nicht, wenn davor ein Titel oder kurzer Name steht: Ohne einen
 * speichert tnefparse 1.4 das Element unter dem Anzeigenamen.
 */
const collectNames = (bytes: Uint8Array, names: string[], subjects: boolean): Uint8Array[] => {
  const source = openStream(bytes);
  const displayNames: string[] = [];
  const attached: AttachedData[] = [];
  // let: Stand des Durchlaufs; wo das nächste Attribut beginnt, sagt erst die Länge des vorigen.
  let scan = { at: HEADER, ansi: decoderFor(WINDOWS_1252) };
  // let: der letzte Titel oder kurze Name des Anhangs, zu dem die folgenden Attribute gehören.
  let shortName = "";
  while (scan.at < bytes.length) {
    const { level, attribute, data, next } = attributeAt(source, scan.at);
    const ansi = ansiAfter(attribute, data, scan.ansi);
    if (attribute === ATT_ATTACH_REND_DATA) shortName = "";
    if (attribute === ATT_ATTACH_TITLE) {
      const title = text(data, PT_STRING8, ansi);
      names.push(title);
      if (level === LEVEL_ATTACHMENT) shortName = title;
    }
    if (attribute === ATT_ATTACH_DATA) attached.push({ data });
    for (const { id, type, value } of attribute === ATT_ATTACHMENT ? propertiesOf(data) : []) {
      if (!(value instanceof Uint8Array)) continue;
      if (id === PR_ATTACH_FILENAME) shortName = text(value, type, ansi);
      if (NAME_IDS.has(id)) names.push(text(value, type, ansi));
      if (id === PR_DISPLAY_NAME) (shortName ? displayNames : names).push(text(value, type, ansi));
      if (id === PR_ATTACH_DATA_BIN) attached.push({ data: value, type });
    }
    scan = { at: next, ansi };
  }
  if (!subjects || !onlyItems(attached)) for (const name of displayNames) names.push(name);
  return attached.flatMap((one) => streamIn(one) ?? []);
};

/**
 * Jeder Name, den der Strom einem Anhang gibt, auch in einer winmail.dat oder einem Outlook-Element
 * darin. Entpacker wählen verschieden unter ihnen und übergehen anderes als `tnefFiles` (die Ebene
 * eines Attributs, die Art eines Anhangs); wer die gepackte Datei beurteilt, braucht darum alle.
 */
export const tnefNames = (bytes: Uint8Array): string[] | null => {
  try {
    const names: string[] = [];
    // Die Schleife läuft auch über die Ströme, die sie selbst anhängt: keine Rekursion, deren
    // Tiefe die Datei bestimmt.
    const streams = [{ bytes, depth: 0 }];
    for (const { bytes, depth } of streams) {
      for (const inner of collectNames(bytes, names, depth < MAX_ITEM_DEPTH)) {
        streams.push({ bytes: inner, depth: depth + 1 });
      }
    }
    return names;
  } catch {
    return null;
  }
};

/** Die Dateien; gelesen wird höchstens bis zur ersten über MAX_TNEF_FILES. */
export const tnefFiles = (bytes: Uint8Array): TnefFile[] | null => {
  try {
    const source = openStream(bytes);
    // let: Stand des Durchlaufs; wo das nächste Attribut beginnt, sagt erst die Länge des vorigen.
    let scan: Scan = {
      at: HEADER,
      ansi: decoderFor(WINDOWS_1252),
      finished: [],
      current: undefined,
    };
    while (scan.at < bytes.length && scan.finished.length <= MAX_TNEF_FILES) {
      scan = scanned(source, scan);
    }
    const { finished, current } = scan;
    return finished.concat((current && fileOf(current)) ?? []);
  } catch {
    return null;
  }
};
