/**
 * Tabellenzeilen einer Firmen-Signatur, in denen eine Angabe fehlt: Eine einfache Zeile („Telefon |
 * [Telefon]“) fällt ganz weg, in einer Layout-Zeile nur, was zu der Angabe gehört. Rein.
 */

/**
 * Every block the editor writes (StarterKit: headings, quotes, lists, code, rules) ends a line, and
 * so does the next one's start: HTML source has text or a logo right in front of a `<div>` (Gmail).
 */
export const LINE_END =
  /(?<=<br\s*\/?>|<hr\s*\/?>|<\/(?:p|div|li|h[1-6]|blockquote|pre|ul|ol|table|tr|td|th)>)|(?=<(?:p|div|li|h[1-6]|blockquote|pre|ul|ol|table|tr|td|th|hr)\b)/i;

/** Steht in einer Zeile, die mit ihrer Angabe wegfällt, ohne sie selbst zu nennen (ihr Etikett). */
export const DROPPED = "\u0001";

/** A table row without a table inside, and a table left without rows. */
const ROW = /<tr\b[^>]*>(?:(?!<\/?(?:tr|table)\b)[\s\S])*<\/tr>/gi;
const ROWLESS_TABLE =
  /<table\b[^>]*>\s*(?:<colgroup\b[^>]*>[\s\S]*?<\/colgroup>)?\s*(?:<tbody\b[^>]*>\s*<\/tbody>)?\s*<\/table>/gi;

const textOf = (html: string) => html.replace(/<[^>]*>|&nbsp;|&#160;|\u00a0/g, "").trim();

/** Die Zeilen einer Zelle, die Text haben. */
const textLines = (cell: string) => cell.split(LINE_END).filter(textOf);

const reachesDown = (cell: string) => /\browspan\s*=\s*["']?(?:[2-9]|1\d)/i.test(cell);

/** Die Marke steht hinter dem ersten Tag: Davor endete am Beginn eines Blocks schon die Zeile. */
const dropped = (line: string) => line.replace(/^(?:<[^>]*>)?/, (tag) => `${tag}${DROPPED}`);

/** Lässt die Zeilen fallen, die `drops` nennt; gezählt werden nur die mit Text. */
const dropLines = (cell: string, drops: (index: number) => boolean) =>
  cell
    .split(LINE_END)
    .reduce(
      ({ html, index }, line) =>
        textOf(line)
          ? { html: html + (drops(index) ? dropped(line) : line), index: index + 1 }
          : { html: html + line, index },
      { html: "", index: 0 },
    ).html;

const PLACEHOLDER_ONLY = /^\[[^\]]+\]$/;

/**
 * Eine Spalte Etiketten („Telefon“ über „Mobil“) neben der Spalte ihrer Angaben: gleich viele
 * Zeilen, links kein Platzhalter, rechts nichts als Platzhalter. Nennt die Zeile rechts selbst, was
 * sie ist („Tel. [Telefon]“), steht links etwas anderes, etwa die Anschrift.
 */
const isLabelColumn = (labels: string, values: string) => {
  const [left, right] = [textLines(labels), textLines(values).map(textOf)];
  return (
    left.length > 1 &&
    left.length === right.length &&
    !left.some((line) => /\[[^\]]+\]/.test(line)) &&
    right.every((line) => PLACEHOLDER_ONLY.test(line))
  );
};

const withoutMissing = (row: string, lacks: (html: string) => boolean): string => {
  const cells = row.split(/(?<=<\/t[dh]>)/i);
  const own = cells.filter((cell) => !reachesDown(cell));
  if (own.some(lacks) && own.every((cell) => textLines(cell).length <= 1)) {
    // Beginnt hier eine Zelle, die in die nächsten Zeilen reicht (das Logo), bleibt die Zeile leer.
    return own.length === cells.length
      ? ""
      : cells.map((cell) => (reachesDown(cell) ? cell : dropLines(cell, () => true))).join("");
  }
  return cells
    .map((cell, index) => {
      const values = cells[index + 1] ?? "";
      return isLabelColumn(cell, values)
        ? dropLines(cell, (line) => lacks(textLines(values)[line] ?? ""))
        : cell;
    })
    .join("");
};

/** Ohne die Zeilen, deren Angabe fehlt, und ohne eine Tabelle, die dabei alle Zeilen verliert. */
export const withoutMissingRows = (html: string, lacks: (html: string) => boolean): string =>
  html
    .replace(ROW, (row) => (lacks(row) ? withoutMissing(row, lacks) : row))
    .replace(ROWLESS_TABLE, "");
