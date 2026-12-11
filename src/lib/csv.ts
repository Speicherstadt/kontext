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

/**
 * Der Text zwischen den Anführungszeichen: Stücke mit geradem Index stehen außerhalb, mit
 * ungeradem innerhalb. `""` in Anführungszeichen ist so ein leeres Stück außerhalb.
 */
const quoteParts = (text: string) => text.split('"');

/** Das Trennzeichen, das in der ersten Zeile außerhalb von Anführungszeichen am häufigsten steht. */
const separatorOf = (parts: string[]): string => {
  const end = parts.findIndex(
    (part, index) => index % 2 === 0 && (part.includes("\n") || part.includes("\r")),
  );
  const head = end === -1 ? parts : [...parts.slice(0, end), parts[end]!.split(/[\r\n]/)[0]!];
  const firstLine = head.filter((_, index) => index % 2 === 0).join("");
  return SEPARATORS.map((s) => [s, firstLine.split(s).length - 1] as const).reduce((best, next) =>
    next[1] > best[1] ? next : best,
  )[0];
};

/** Das Trennzeichen eines Texts, siehe `separatorOf`. */
export const detectSeparator = (text: string): string => separatorOf(quoteParts(text));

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
  cursor.field.push(piece);
  return cursor;
};

/** Schließt das Feld ab; nach einem Zeilenumbruch auch die Zeile, außer sie ist leer. */
const endField = (cursor: Cursor, newRow: boolean): Cursor => {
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
 * Die Zeilen der Datei; ein Feld in Anführungszeichen darf Trennzeichen, `""` und Zeilenumbrüche
 * enthalten (RFC 4180). Ein Anführungszeichen mitten im Feld öffnet ebenfalls, eines ohne
 * Gegenstück liest bis zum Ende.
 */
export const parseCsv = (text: string, separator?: string): string[][] => {
  const parts = quoteParts(text);
  const sep = separator ?? separatorOf(parts);
  const split = breaks(sep);
  const start: Cursor = { field: [], row: [], rows: [] };
  const end = parts.reduce((cursor, part, index) => {
    if (index % 2 === 1) return append(cursor, part);
    // Ein leeres Stück außerhalb, auf das noch ein Anführungszeichen folgt, war `""` innerhalb.
    if (part === "" && index > 0 && index < parts.length - 1) return append(cursor, '"');
    return readOutside(cursor, part, split, sep);
  }, start);
  return endField(end, true).rows;
};
