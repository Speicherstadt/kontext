/**
 * Die Textebene von iCalendar (RFC 5545 §3.1–3.3): maskierte TEXT-Werte, Parameter in
 * Anführungszeichen, gefaltete Zeilen und UTC-Zeitstempel. Gemeinsam genutzt von den Aufgaben für
 * CalDAV (server/dav/ical.ts), den Einladungen (itip.ts) und dem vCard-Export (vcard.ts), der
 * genauso faltet. Rein.
 */

/** A TEXT value: "\\", ";", "," escaped, line breaks as "\n" (§3.3.11). */
export const writeText = (value: string) =>
  value.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");

/**
 * A parameter value (§3.2): in quotes when it holds ":", ";" or ","; a quote itself cannot be
 * written there and goes, control characters too.
 */
export const paramValue = (value: string) => {
  // biome-ignore lint/suspicious/noControlCharactersInRegex: control characters are not allowed
  const clean = value.replace(/["\u0000-\u001f\u007f]/g, "");
  return /[:;,]/.test(clean) ? `"${clean}"` : clean;
};

/**
 * Zeilen über 75 Oktette gefaltet (RFC 5545 §3.1, für vCard RFC 6350 §3.2), nie mitten in einem
 * Zeichen: die erste Zeile 75 Oktette, jede weitere 74 hinter dem Leerzeichen. `encodeInto`
 * schreibt nur ganze Zeichen und sagt, wie viele UTF-16-Einheiten passten.
 */
export const fold = (line: string): string => {
  const encoder = new TextEncoder();
  if (encoder.encode(line).length <= 75) return line;
  const parts: string[] = [];
  // let: Cursor über die Zeile, je Teil um die Einheiten weiter, die `encodeInto` las
  let start = 0;
  while (start < line.length) {
    const limit = parts.length ? 74 : 75;
    // Höchstens `limit` Einheiten passen in `limit` Oktette.
    const end =
      start + encoder.encodeInto(line.slice(start, start + limit), new Uint8Array(limit)).read;
    parts.push(line.slice(start, end));
    start = end;
  }
  return parts.join("\r\n ");
};

/** "20261120T090000Z": an instant as a UTC DATE-TIME (§3.3.5, form #2). */
export const utcStamp = (date: Date) =>
  date.toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
