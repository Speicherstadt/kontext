/**
 * CSV files as Excel, Outlook and Google write them (RFC 4180 quoting). Excel in Germany saves
 * Windows-1252 with ";" between the fields, Outlook and Google UTF-8 with ",". Pure.
 */

/** UTF-16 by its BOM (LibreOffice's "Unicode (UTF-16)" CSV, Excel's Unicode text); null without one. */
const utf16 = (bytes: Uint8Array): string | null =>
  bytes[0] === 0xff && bytes[1] === 0xfe
    ? new TextDecoder("utf-16le").decode(bytes)
    : bytes[0] === 0xfe && bytes[1] === 0xff
      ? new TextDecoder("utf-16be").decode(bytes)
      : null;

/**
 * UTF-16 when it starts with its BOM, UTF-8 when the bytes are valid UTF-8 (a BOM is dropped),
 * otherwise Windows-1252.
 */
export const decodeText = (bytes: Uint8Array): string => {
  const wide = utf16(bytes);
  if (wide !== null) return wide;
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
};

const SEPARATORS = [";", ",", "\t"] as const;

/** Was in Anführungszeichen steht; eine Anführung ohne Gegenstück reicht bis zum Ende. */
const QUOTED = /"[^"]*(?:"|$)/g;

/**
 * Das Trennzeichen, das in der ersten Zeile außerhalb von Anführungszeichen am häufigsten steht.
 * Gezählt wird über die Länge ohne das Zeichen: `split` gäbe ein Stück je Trennzeichen.
 */
export const detectSeparator = (text: string): string => {
  const firstLine = text.replace(QUOTED, "").split(/[\r\n]/, 1)[0] ?? "";
  return SEPARATORS.map(
    (s) => [s, firstLine.length - firstLine.replaceAll(s, "").length] as const,
  ).reduce((best, next) => (next[1] > best[1] ? next : best))[0];
};

/** Ein UTF-16-Zeichen als Escape für einen regulären Ausdruck. */
const escaped = (char: string) => `\\u${char.charCodeAt(0).toString(16).padStart(4, "0")}`;

/**
 * Trennzeichen und Zeilenumbrüche als eigene Stücke von `split`. Das Trennzeichen geht dem
 * Zeilenumbruch vor; eines aus mehr oder weniger als einem Zeichen trennt nie.
 */
const breaks = (separator: string) =>
  new RegExp(
    `(${[...(separator.length === 1 ? [escaped(separator)] : []), "\\r\\n?", "\\n"].join("|")})`,
  );

/**
 * Stand beim Lesen: die Stücke des Felds, die Felder der Zeile und die Zeilen. Alle drei wachsen
 * per push; ein neues Array je Stück wäre bei großen Dateien quadratisch. Ein neuer Stand entsteht
 * nur an Trennzeichen und Zeilenumbrüchen.
 */
type Cursor = { readonly field: string[]; readonly row: string[]; readonly rows: string[][] };

/** Hängt ein Stück an das Feld. */
const append = (cursor: Cursor, piece: string): Cursor => {
  if (piece) cursor.field.push(piece);
  return cursor;
};

/** Schließt das Feld ab; nach einem Zeilenumbruch auch die Zeile, außer sie ist leer. */
const endField = (cursor: Cursor, newRow: boolean): Cursor => {
  // Eine leere Zeile fügt nichts hinzu und braucht keinen neuen Stand.
  if (newRow && cursor.row.length === 0 && cursor.field.length === 0) return cursor;
  cursor.row.push(cursor.field.join(""));
  if (!newRow) return { ...cursor, field: [] };
  if (cursor.row.some((value) => value.trim())) cursor.rows.push(cursor.row);
  return { ...cursor, field: [], row: [] };
};

/**
 * Ein Stück außerhalb von Anführungszeichen: Text, Trennzeichen und Zeilenumbrüche. Ein Stück nur
 * aus dem Trennzeichen (`"a","b"`) kommt ohne `split` aus; das macht Exporte aus Outlook und Google
 * deutlich schneller.
 */
const readOutside = (cursor: Cursor, part: string, separator: RegExp, sep: string): Cursor =>
  sep.length === 1 && part === sep
    ? endField(cursor, false)
    : part
        .split(separator)
        .reduce(
          (next, token, index) =>
            index % 2 === 0 ? append(next, token) : endField(next, token !== sep),
          cursor,
        );

/**
 * Zeichen je Block. Gelesen wird in Blöcken, weil `split` ein Stück je Anführungszeichen,
 * Trennzeichen und Zeilenumbruch gibt und V8 den Prozess beendet, sobald ein Array mehr als 2^27
 * Einträge bräuchte: So hängt kein Array von der Größe der Datei ab.
 */
const BLOCK = 1 << 16;

/** Wo Block `n` beginnt: nie zwischen `\r` und `\n`, die zusammen ein Zeilenumbruch sind. */
const blockStart = (text: string, n: number): number => {
  const at = Math.min(n * BLOCK, text.length);
  return text[at - 1] === "\r" && text[at] === "\n" ? at + 1 : at;
};

/** Stand zwischen den Blöcken: der Stand beim Lesen und die Zahl der Anführungszeichen davor. */
type Reader = { readonly cursor: Cursor; readonly quotes: number };

/**
 * Liest den Block von `from` bis vor `to`. Die Stücke zwischen den Anführungszeichen stehen
 * abwechselnd außerhalb und innerhalb; wo das erste steht, sagt die Zahl der Anführungszeichen
 * davor. Das erste und das letzte Stück können an der Grenze geteilt sein: Beide Teile hängen an
 * dasselbe Feld, und das letzte ist leer, wenn der Block mit einem Anführungszeichen endet.
 */
const readBlock = (
  reader: Reader,
  text: string,
  from: number,
  to: number,
  separator: RegExp,
  sep: string,
): Reader => {
  const parts = text.slice(from, to).split('"');
  const afterQuote = text[from - 1] === '"';
  const cursor = parts.reduce((next, part, index) => {
    if ((reader.quotes + index) % 2 === 1) return append(next, part);
    // Ein leeres Stück außerhalb zwischen zwei Anführungszeichen war `""` innerhalb.
    const betweenQuotes = (index > 0 || afterQuote) && index < parts.length - 1;
    return part === "" && betweenQuotes
      ? append(next, '"')
      : readOutside(next, part, separator, sep);
  }, reader.cursor);
  return { cursor, quotes: reader.quotes + parts.length - 1 };
};

/**
 * Die Zeilen der Datei; ein Feld in Anführungszeichen darf Trennzeichen, `""` und Zeilenumbrüche
 * enthalten (RFC 4180). Ein Anführungszeichen mitten im Feld öffnet ebenfalls, eines ohne
 * Gegenstück liest bis zum Ende.
 */
export const parseCsv = (text: string, separator = detectSeparator(text)): string[][] => {
  const split = breaks(separator);
  const start: Reader = { cursor: { field: [], row: [], rows: [] }, quotes: 0 };
  const end = Array.from({ length: Math.ceil(text.length / BLOCK) }, (_, n) => n).reduce(
    (reader, n) =>
      readBlock(reader, text, blockStart(text, n), blockStart(text, n + 1), split, separator),
    start,
  );
  return endField(end.cursor, true).rows;
};
