/**
 * Die Namen, die eine winmail.dat ihren Anhängen gibt, für den Hinweis auf riskante Anhänge
 * (risky-attachment.ts). Den Strom liest tnef.ts.
 */
import {
  ATT_ATTACH_DATA,
  ATT_ATTACH_REND_DATA,
  ATT_ATTACH_TITLE,
  ATT_ATTACHMENT,
  ATT_OEM_CODEPAGE,
  ansiAfter,
  attributeAt,
  decoderFor,
  HEADER,
  LEVEL_ATTACHMENT,
  openStream,
  PR_ATTACH_DATA_BIN,
  PR_ATTACH_LONG_FILENAME,
  type Property,
  PT_OBJECT,
  PT_STRING8,
  PT_UNICODE,
  propertiesOf,
  SIGNATURE,
  sourceOf,
  text,
  u32,
  WINDOWS_1252,
  withPadding,
} from "./tnef";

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

/** Die Daten eines Anhangs und seine Anzeigenamen, die hinter einem Titel oder kurzen Namen stehen. */
type Attachment = { data: AttachedData[]; displayNames: string[] };

/**
 * Ob ein Anhang nur ein Outlook-Element ist. Dann ist sein Anzeigename der Betreff („Angebot
 * example.com“); andere Daten kann ein Entpacker unter dem Anzeigenamen ablegen.
 */
const onlyItem = ({ data }: Attachment) =>
  data.some(isItem) && data.every((one) => isItem(one) || isItemNotice(one));

/** Legt zu `names`, welche Anzeigenamen eines Anhangs zählen, und gibt die Ströme darin zurück. */
const finished = (attachment: Attachment, names: string[], subjects: boolean): Uint8Array[] => {
  if (!subjects || !onlyItem(attachment)) {
    for (const name of attachment.displayNames) names.push(name);
  }
  return attachment.data.flatMap((one) => streamIn(one) ?? []);
};

/**
 * Die Kennung eines Attributs ohne die Typangabe in den oberen 16 Bits: tnefparse 1.4 und tnef 1.4.18
 * unterscheiden Attribute nur danach, ytnef nach beidem.
 */
const idOf = (attribute: number) => attribute & 0xffff;
const REND_DATA = idOf(ATT_ATTACH_REND_DATA);
const TITLE = idOf(ATT_ATTACH_TITLE);
const DATA = idOf(ATT_ATTACH_DATA);
const PROPERTIES = idOf(ATT_ATTACHMENT);
const CODEPAGE = idOf(ATT_OEM_CODEPAGE);

/**
 * Codepages, in denen ASCII-Zeichen andere Bytes haben: EBCDIC und UTF-7 (65000), nach „Code Page
 * Identifiers“ (learn.microsoft.com). tnefparse 1.4 liest Texte in jeder Codepage, die Python kennt,
 * unter Windows ab 3.14 in jeder von Windows; ytnef und tnef nehmen die Bytes, wie sie sind. UTF-16
 * und UTF-32 (1200, 1201, 12000, 12001) nimmt keiner als Codepage.
 */
const NOT_ASCII = new Set([
  37, 273, 424, 500, 870, 875, 1026, 1047, 1140, 1141, 1142, 1143, 1144, 1145, 1146, 1147, 1148,
  1149, 20273, 20277, 20278, 20280, 20284, 20285, 20290, 20297, 20420, 20423, 20424, 20833, 20838,
  20871, 20880, 20905, 20924, 21025, 21027, 50930, 50931, 50933, 50935, 50936, 50937, 50939, 65000,
]);

const PT_CURRENCY = 0x0006;
const PT_APPTIME = 0x0007;

/**
 * Ob alle Entpacker eine Eigenschaft gleich lesen, also auch dieselbe als nächste sehen. ytnef
 * nimmt für PT_CURRENCY und PT_APPTIME 4 statt 8 Bytes, ytnef und tnefparse zählen mehrere Werte
 * anders, ytnef und tnef lesen `kind` als Zahl der Namen, und tnefparse achtet in PT_UNICODE auf
 * die Bytefolge. Anhänge aus Outlook haben nichts davon (Beispiele von ytnef, tnefparse und tnef).
 */
const readAlike = ({ type, value, times, kind }: Property) =>
  type !== PT_CURRENCY &&
  type !== PT_APPTIME &&
  times === 1 &&
  kind <= 1 &&
  !(type === PT_UNICODE && value instanceof Uint8Array && value[0] === 0xfe && value[1] === 0xff);

const isText = (type: number) => type === PT_STRING8 || type === PT_UNICODE;

/** Ob eine Eigenschaft einen Namen hält; ist sie mit einer Nummer benannt, liest tnef sie als diese. */
const isName = ({ id, number }: Property) => NAME_IDS.has(id) || NAME_IDS.has(idOf(number));
/** Ebenso, ob sie die Daten des Anhangs hält. */
const isData = ({ id, number }: Property) =>
  id === PR_ATTACH_DATA_BIN || idOf(number) === PR_ATTACH_DATA_BIN;

/**
 * Der Name in einer Eigenschaft, ohne einen "", und wie tnefparse 1.4 ihn liest: mit den Bytes, die
 * ihn auf vier auffüllen (parse_property in mapi.py).
 */
const readings = ({ type, value }: Property, ansi: TextDecoder): [string, ...string[]] => {
  if (!(value instanceof Uint8Array)) return [""];
  const name = text(value, type, ansi);
  const longer = text(withPadding(value), type, ansi);
  return longer === name ? [name] : [name, longer];
};

/** Die Eigenschaften eines Anhangs; wirft bei einer, die Entpacker verschieden lesen. */
function* attachmentProperties(data: Uint8Array): Generator<Property> {
  for (const property of propertiesOf(data)) {
    if (!readAlike(property)) throw new RangeError("ambiguous MAPI property");
    yield property;
  }
}

/**
 * Legt die Namen eines Stroms zu `names` und gibt die Ströme darin zurück. Mit `subjects` zählt der
 * Anzeigename eines Outlook-Elements nicht, wenn davor ein Titel oder kurzer Name steht: Ohne einen
 * speichert tnefparse 1.4 das Element unter dem Anzeigenamen.
 */
const collectNames = (bytes: Uint8Array, names: string[], subjects: boolean): Uint8Array[] => {
  const source = openStream(bytes);
  const streams: Uint8Array[] = [];
  // let: der Anhang, zu dem die folgenden Attribute gehören; der erste hält, was vor dem ersten
  // attAttachRendData steht.
  let current: Attachment = { data: [], displayNames: [] };
  // let: Stand des Durchlaufs; wo das nächste Attribut beginnt, sagt erst die Länge des vorigen.
  let scan = { at: HEADER, ansi: decoderFor(WINDOWS_1252) };
  // let: der letzte Titel oder kurze Name des Anhangs, zu dem die folgenden Attribute gehören.
  let shortName = "";
  while (scan.at < bytes.length) {
    const { level, attribute, data, next } = attributeAt(source, scan.at);
    const ansi = ansiAfter(attribute, data, scan.ansi);
    const id = idOf(attribute);
    if (id === CODEPAGE && NOT_ASCII.has(u32(sourceOf(data), 0))) {
      throw new RangeError("code page without ASCII");
    }
    if (id === REND_DATA) shortName = "";
    // Nur was jeder Entpacker als Beginn liest: Sonst gehörten für einen die Daten dahinter noch
    // zum Anhang davor.
    if (attribute === ATT_ATTACH_REND_DATA && level === LEVEL_ATTACHMENT) {
      for (const stream of finished(current, names, subjects)) streams.push(stream);
      current = { data: [], displayNames: [] };
    }
    if (id === TITLE) {
      const title = text(data, PT_STRING8, ansi);
      names.push(title);
      if (level === LEVEL_ATTACHMENT) shortName = title;
    }
    if (id === DATA) current.data.push({ data });
    for (const property of id === PROPERTIES ? attachmentProperties(data) : []) {
      const { id: tag, type, value } = property;
      if (isData(property) && value instanceof Uint8Array) current.data.push({ data: value, type });
      // Nur Namen als Text lesen: Die Daten stehen bei Strömen ineinander in jedem äußeren noch einmal.
      if (!isName(property) && tag !== PR_DISPLAY_NAME) continue;
      const read = readings(property, ansi);
      if (tag === PR_ATTACH_FILENAME && level === LEVEL_ATTACHMENT) {
        shortName = isText(type) ? read[0] : "";
      }
      if (isName(property)) names.push(...read);
      if (tag === PR_DISPLAY_NAME) (shortName ? current.displayNames : names).push(...read);
    }
    scan = { at: next, ansi };
  }
  return streams.concat(finished(current, names, subjects));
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
