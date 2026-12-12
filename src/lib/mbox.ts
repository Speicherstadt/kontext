/**
 * An .mbox file (RFC 4155) as single mails, read piece by piece so that a Google Takeout of
 * several GB never sits in memory: each mail starts after a "From " line, and a body line that
 * began with "From " was written as ">From " (mboxrd: one ">" more per level), which is undone.
 * The flags the exporters leave in the header (Gmail, Thunderbird, mutt and Apple's mail) become
 * JMAP keywords (RFC 8621 §4.1.1). `mboxEntry` writes a mail the same way, for the export.
 */
import { headerValue } from "./eml-import";

/** How much of a file is read at once. */
const PIECE = 4 * 1024 * 1024;

/** The file in pieces, by `slice`, which every browser and Bun know. */
export async function* blobPieces(blob: Blob, size = PIECE): AsyncGenerator<Uint8Array> {
  const starts = Array.from({ length: Math.ceil(blob.size / size) }, (_, index) => index * size);
  for (const start of starts) {
    yield new Uint8Array(await blob.slice(start, start + size).arrayBuffer());
  }
}

const LF = 10;
const FROM_LINE = [...new TextEncoder().encode("From ")];

/** Whether `line` starts with `>` × `quotes` and then "From ". */
const isFrom = (line: Uint8Array, quotes: number) =>
  line.length >= quotes + FROM_LINE.length &&
  line.subarray(0, quotes).every((byte) => byte === 0x3e) &&
  FROM_LINE.every((byte, index) => line[quotes + index] === byte);

const isEscapedFrom = (line: Uint8Array) => {
  const quotes = line.findIndex((byte) => byte !== 0x3e);
  return quotes > 0 && isFrom(line, quotes);
};

const isBlank = (line: Uint8Array) =>
  (line.length === 1 && line[0] === LF) || (line.length === 2 && line[0] === 13 && line[1] === LF);

const concat = (parts: Uint8Array[]): Uint8Array<ArrayBuffer> => {
  const all = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  // Der Fold trägt, wo der nächste Teil beginnt; geschrieben wird nur in den neuen Puffer.
  parts.reduce((offset, part) => {
    all.set(part, offset);
    return offset + part.length;
  }, 0);
  return all;
};

/** One mail from its lines; the blank line before the next "From " belongs to the mbox. */
const joined = (lines: Uint8Array[]) =>
  concat(lines.length && isBlank(lines[lines.length - 1]!) ? lines.slice(0, -1) : lines);

/**
 * Jedes Byte als ein Zeichen (windows-1252, Encoding Standard: keine Lücke, nichts wird
 * zusammengefasst), sodass eine Stelle im Text dieselbe in den Bytes ist. So finden reguläre
 * Ausdrücke Zeilen in Bytes.
 */
const latin1 = new TextDecoder("latin1");

/** Die Zeilen von `data`, die mit LF enden, jede mit ihrem Zeilenende. */
function* completeLines(data: Uint8Array): Generator<Uint8Array> {
  for (const { index, 0: line } of latin1.decode(data).matchAll(/[^\n]*\n/g)) {
    yield data.subarray(index, index + line.length);
  }
}

/** The file's lines, each with its line end. */
async function* linesOf(pieces: AsyncIterable<Uint8Array>): AsyncGenerator<Uint8Array> {
  // Bleibt `let`: der Anfang einer Zeile, deren Ende erst das nächste Stück bringt, lebt über die
  // Schritte von `for await` hinweg, und über einen asynchronen Strom gibt es keinen Fold.
  let rest = new Uint8Array(0);
  for await (const piece of pieces) {
    const data = rest.length ? concat([rest, piece]) : piece;
    const complete = data.lastIndexOf(LF) + 1;
    yield* completeLines(data.subarray(0, complete));
    rest = data.slice(complete);
  }
  if (rest.length) yield rest;
}

/** The mails of an mbox, in order; anything before the first "From " line is no mail. */
export async function* splitMbox(
  pieces: AsyncIterable<Uint8Array>,
): AsyncGenerator<Uint8Array<ArrayBuffer>> {
  // Bleibt `let`: die Zeilen der Mail, die gerade gelesen wird, über die Schritte von `for await`
  // hinweg; undefined vor der ersten "From "-Zeile.
  let lines: Uint8Array[] | undefined;
  for await (const line of linesOf(pieces)) {
    if (isFrom(line, 0)) {
      if (lines?.length) yield joined(lines);
      lines = [];
    } else if (lines) {
      lines.push(isEscapedFrom(line) ? line.subarray(1) : line);
    }
  }
  if (lines?.length) yield joined(lines);
}

export type MboxFlags = { deleted: boolean; keywords: Record<string, true> };

/** Thunderbird's X-Mozilla-Status bits (comm-central mailnews/base/public/nsMsgMessageFlags.idl). */
const MOZILLA = { read: 0x1, replied: 0x2, marked: 0x4, expunged: 0x8 };

const keywordsOf = (seen: boolean, flagged: boolean, answered: boolean) => ({
  ...(seen ? { $seen: true as const } : {}),
  ...(flagged ? { $flagged: true as const } : {}),
  ...(answered ? { $answered: true as const } : {}),
});

/**
 * Read, flagged and answered from the header of one mail, and whether Thunderbird had deleted it
 * without compacting the folder yet. A mail without any of these headers counts as read, like an
 * imported .eml.
 */
export const mboxFlags = (head: string): MboxFlags => {
  const gmail = headerValue(head, "x-gmail-labels");
  if (gmail) {
    const labels = gmail.split(",").map((label) => label.trim().toLowerCase());
    const keywords = keywordsOf(!labels.includes("unread"), labels.includes("starred"), false);
    return { deleted: false, keywords };
  }
  const mozilla = headerValue(head, "x-mozilla-status");
  if (mozilla && /^[0-9a-f]{1,4}$/i.test(mozilla)) {
    const bits = Number.parseInt(mozilla, 16);
    const has = (bit: number) => (bits & bit) !== 0;
    const keywords = keywordsOf(has(MOZILLA.read), has(MOZILLA.marked), has(MOZILLA.replied));
    return { deleted: has(MOZILLA.expunged), keywords };
  }
  const status = headerValue(head, "status");
  const extra = headerValue(head, "x-status") ?? "";
  if (status === undefined && !extra) return { deleted: false, keywords: { $seen: true } };
  const keywords = keywordsOf(
    (status ?? "").includes("R"),
    extra.includes("F"),
    extra.includes("A"),
  );
  return { deleted: extra.includes("D"), keywords };
};

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const two = (n: number) => String(n).padStart(2, "0");

/** "Thu Nov  5 09:04:00 2026": the date of the "From " line, asctime in UTC (RFC 4155 App. A). */
export const asctime = (date: Date) =>
  `${DAYS[date.getUTCDay()]} ${MONTHS[date.getUTCMonth()]} ${String(date.getUTCDate()).padStart(2)} ` +
  `${two(date.getUTCHours())}:${two(date.getUTCMinutes())}:${two(date.getUTCSeconds())} ${date.getUTCFullYear()}`;

/** Status and X-Status as mutt writes them; `mboxFlags` and Thunderbird read them back. */
const statusLines = (keywords: Record<string, boolean>) => {
  const extra = `${keywords.$flagged ? "F" : ""}${keywords.$answered ? "A" : ""}`;
  return [`Status: ${keywords.$seen ? "RO" : "O"}`, ...(extra ? [`X-Status: ${extra}`] : [])];
};

export type MboxMail = { sender: string; receivedAt: Date; keywords: Record<string, boolean> };

const QUOTE = new Uint8Array([0x3e]);

/**
 * The header fields `mboxFlags` reads the flags from. A mail imported from an mbox still carries
 * them as they were then; Gmail's and Thunderbird's win over the Status written now, so they go.
 */
const FLAG_FIELD = /^(status|x-status|x-mozilla-status2?|x-gmail-labels)[ \t]*:/i;
const isContinued = (line: string) => line.startsWith(" ") || line.startsWith("\t");

/** Was aus der Mail herausfällt (`drop` Bytes ab `at`) oder davor ein ">" bekommt (`drop` 0). */
type Edit = { at: number; drop: number };

/**
 * Wo der Kopf endet: an seiner ersten Leerzeile oder mit der Mail. Eine Zeile beginnt erst nach LF.
 */
const headEnd = (text: string) => {
  const blank = /(?:^|\n)(\r?\n)/.exec(text);
  return blank ? blank.index + blank[0].length - (blank[1]?.length ?? 0) : text.length;
};

/** Die Zeilen des Kopfs, die wegfallen: die Felder der Markierungen samt ihren Folgezeilen. */
const droppedFields = (head: string): Edit[] =>
  Array.from(head.matchAll(/[^\n]*\n|[^\n]+/g)).reduce<{ dropping: boolean; edits: Edit[] }>(
    ({ dropping, edits }, { index, 0: line }) => {
      const drops = (dropping && isContinued(line)) || FLAG_FIELD.test(line);
      if (drops) edits.push({ at: index, drop: line.length });
      return { dropping: drops, edits };
    },
    { dropping: false, edits: [] },
  ).edits;

/** Jede Zeile aus ">" und "From ", in Kopf und Text: sie bekommt ein ">" mehr (mboxrd). */
const quotedLines = (text: string): Edit[] =>
  Array.from(text.matchAll(/(?:^|\n)(>*From )/g), ({ index, 0: all, 1: line }) => ({
    at: index + all.length - (line?.length ?? 0),
    drop: 0,
  }));

/**
 * One mail as it goes into an mbox, the inverse of `splitMbox`: the "From " line and the status
 * in place of the flag fields the header had, the message with one ">" more before every line of
 * ">"s and "From " (mboxrd), and the blank line before the next one, in the mail's own line ends.
 * The parts go into a Blob as they are.
 */
export const mboxEntry = (raw: Uint8Array, { sender, receivedAt, keywords }: MboxMail) => {
  const firstEnd = raw.indexOf(LF);
  const eol = firstEnd > 0 && raw[firstEnd - 1] === 13 ? "\r\n" : "\n";
  const from = `From ${sender.replace(/\s/g, "") || "MAILER-DAEMON"} ${asctime(receivedAt)}`;
  const encoder = new TextEncoder();
  const head: Uint8Array[] = [encoder.encode([from, ...statusLines(keywords), ""].join(eol))];
  // The message goes in in runs between the lines that need a ">" or are left out.
  const text = latin1.decode(raw);
  const edits = [...droppedFields(text.slice(0, headEnd(text))), ...quotedLines(text)].sort(
    (a, b) => a.at - b.at,
  );
  const resumes = (edit: Edit | undefined) => (edit ? edit.at + edit.drop : 0);
  const runs = edits.flatMap((edit, index) => [
    raw.subarray(resumes(edits[index - 1]), edit.at),
    ...(edit.drop ? [] : [QUOTE]),
  ]);
  const endsInLine = raw[raw.length - 1] === LF;
  const tail = [raw.subarray(resumes(edits.at(-1))), encoder.encode(endsInLine ? eol : eol + eol)];
  return [...head, ...runs, ...tail];
};
