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
  const size = encoder.encode(line).length;
  if (size <= 75) return line;
  // Jeder Teil außer dem letzten hat mindestens 71 Oktette (ein Zeichen hat höchstens 4).
  const most = Math.ceil(size / 71) + 1;
  return Array.from({ length: most }, (_, part) => (part ? 74 : 75)).reduce(
    (folded, limit, part) => {
      if (folded.start >= line.length) return folded;
      // Höchstens `limit` Einheiten passen in `limit` Oktette.
      const piece = line.slice(folded.start, folded.start + limit);
      const end = folded.start + encoder.encodeInto(piece, new Uint8Array(limit)).read;
      const text = line.slice(folded.start, end);
      return { text: part ? `${folded.text}\r\n ${text}` : text, start: end };
    },
    { text: "", start: 0 },
  ).text;
};

/** "20261120T090000Z": an instant as a UTC DATE-TIME (§3.3.5, form #2). */
export const utcStamp = (date: Date) =>
  date.toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
