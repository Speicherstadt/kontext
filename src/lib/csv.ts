/**
 * CSV files as Excel, Outlook and Google write them (RFC 4180 quoting), and one written for them.
 * Excel in Germany saves Windows-1252 with ";" between the fields, Outlook and Google UTF-8 with
 * ",". Pure.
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
 * Das Trennzeichen, das in der ersten Zeile außerhalb von Anführungszeichen am häufigsten steht.
 * Gelesen wird nur bis zum Ende der ersten Zeile: `parseCsv` fragt bei jedem Aufruf ohne
 * Trennzeichen, und dahinter kann die ganze Datei stehen.
 */
export const detectSeparator = (text: string): string => {
  const counts = new Map<string, number>(SEPARATORS.map((s) => [s, 0]));
  // let: ob der Cursor in Anführungszeichen steht, Zeichen für Zeichen bis zum Ende der ersten Zeile
  let quoted = false;
  for (const char of text) {
    if (char === '"') quoted = !quoted;
    else if (!quoted && (char === "\n" || char === "\r")) break;
    else if (!quoted && counts.has(char)) counts.set(char, counts.get(char)! + 1);
  }
  return [...counts].reduce((best, next) => (next[1] > best[1] ? next : best))[0];
};

/** Ein UTF-16-Zeichen als Escape für einen regulären Ausdruck. */
const escaped = (char: string) => `\\u${char.charCodeAt(0).toString(16).padStart(4, "0")}`;

/**
 * Wo der Cursor außerhalb von Anführungszeichen hält: an Anführungszeichen, Zeilenumbrüchen und am
 * Trennzeichen. Eines aus mehr oder weniger als einem Zeichen trennt nie.
 */
const stops = (separator: string) =>
  new RegExp(`["\\r\\n${separator.length === 1 ? escaped(separator) : ""}]`, "g");

/**
 * Die Zeilen der Datei; ein Feld in Anführungszeichen darf Trennzeichen, `""` und Zeilenumbrüche
 * enthalten (RFC 4180). Ein Anführungszeichen mitten im Feld öffnet ebenfalls, eines ohne
 * Gegenstück liest bis zum Ende. Der Text zwischen zwei Halten kommt am Stück ins Feld: Zeichen für
 * Zeichen wäre bei großen Dateien deutlich langsamer.
 */
export const parseCsv = (text: string, separator = detectSeparator(text)): string[][] => {
  const stop = stops(separator);
  const rows: string[][] = [];
  // let: die Felder der Zeile, die der Cursor gerade liest
  let row: string[] = [];
  // let: das Feld bis zum Cursor
  let field = "";
  // let: ob der Cursor in Anführungszeichen steht
  let quoted = false;
  // let: Cursor über den Text, er springt von Halt zu Halt
  let at = 0;
  const endField = () => {
    row.push(field);
    field = "";
  };
  const endRow = () => {
    // Eine Zeile ohne Zeichen fügt nichts hinzu, eine nur aus Trennzeichen oder Leerraum auch nicht.
    if (!field && row.length === 0) return;
    endField();
    if (row.some((value) => value.trim())) rows.push(row);
    row = [];
  };
  while (at < text.length) {
    if (quoted) {
      const close = text.indexOf('"', at);
      const end = close === -1 ? text.length : close;
      field += text.slice(at, end);
      at = end + 1;
      // `""` in Anführungszeichen steht für ein Anführungszeichen.
      if (text[at] === '"') {
        field += '"';
        at++;
      } else quoted = false;
      continue;
    }
    stop.lastIndex = at;
    const end = stop.exec(text)?.index ?? text.length;
    field += text.slice(at, end);
    const char = text[end];
    at = end + 1;
    // Das Trennzeichen geht dem Zeilenumbruch vor.
    if (char === '"') quoted = true;
    else if (char === separator) endField();
    else if (char !== undefined) {
      if (char === "\r" && text[at] === "\n") at++;
      endRow();
    }
  }
  endRow();
  return rows;
};

/**
 * Womit eine Zelle beginnt, die Excel, LibreOffice oder Google als Formel ausführen, auch hinter
 * Leerraum und in den breiten Schreibweisen (OWASP, „CSV Injection“).
 */
const FORMULA = /^\s*[=+\-@\uff1d\uff0b\uff0d\uff20]|^[\t\r\n]/;

const cell = (text: string): string =>
  `"${(FORMULA.test(text) ? `'${text}` : text).replaceAll('"', '""')}"`;

/**
 * Die Zeilen als CSV für Excel: UTF-8 mit BOM (sonst liest Excel Umlaute falsch), CRLF, jedes Feld in
 * Anführungszeichen. Was eine Formel wäre, bekommt ein Hochkomma davor und bleibt so Text.
 */
export const toCsv = (rows: string[][], separator: string): string =>
  `\uFEFF${rows.map((row) => `${row.map(cell).join(separator)}\r\n`).join("")}`;
