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
 * A quoted part of a field up to the closing quote, or to the end of the text when it has none
 * (RFC 4180 §2: "" inside stands for one quote).
 */
const QUOTED = '"[^"]*"?';

/** The separator found most often in the first line, outside quotes. */
export const detectSeparator = (text: string): string => {
  const firstLine = text.match(new RegExp(`^(?:${QUOTED}|[^"\\r\\n]+)*`))?.[0] ?? "";
  const outside = firstLine.replace(new RegExp(QUOTED, "g"), "");
  return SEPARATORS.map((s) => [s, outside.split(s).length - 1] as const).reduce((best, next) =>
    next[1] > best[1] ? next : best,
  )[0];
};

/** One UTF-16 unit as an escape, the same inside and outside a character class. */
const escaped = (char: string) => `\\u${char.charCodeAt(0).toString(16).padStart(4, "0")}`;

/**
 * The parts of a CSV text: a quoted part (group 1, with its "" doubled), a separator (2), a line
 * break (3) or plain text (4), in that order of precedence. Ein Trennzeichen aus mehr oder
 * weniger als einem Zeichen trennt nie.
 */
const csvTokens = (separator: string) => {
  const sep = separator.length === 1 ? escaped(separator) : null;
  return new RegExp(
    `"((?:[^"]+|"")*)"?|(${sep ?? "(?!)"})|(\\r\\n|\\r|\\n)|([^"\\r\\n${sep ?? ""}]+)`,
    "g",
  );
};

/** The items between the breaks, also before the first and after the last one. */
const splitWhere = <T>(items: T[], isBreak: (item: T) => boolean): T[][] => {
  const breaks = items.flatMap((item, index) => (isBreak(item) ? [index] : []));
  return [-1, ...breaks].map((from, k) => items.slice(from + 1, breaks[k] ?? items.length));
};

/** The rows of the file; a quoted field may hold the separator, `""` and line breaks. */
export const parseCsv = (text: string, separator = detectSeparator(text)): string[][] =>
  splitWhere(Array.from(text.matchAll(csvTokens(separator))), (token) => token[3] !== undefined)
    .map((line) =>
      splitWhere(line, (token) => token[2] !== undefined).map((field) =>
        field
          .map((token) => (token[1] !== undefined ? token[1].replace(/""/g, '"') : token[0]))
          .join(""),
      ),
    )
    .filter((row) => row.some((value) => value.trim()));
