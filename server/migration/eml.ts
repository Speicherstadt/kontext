/**
 * The few header fields a move needs from a mail (RFC 5322): its Message-ID against duplicates,
 * the date it arrived and whether it was read (readpst writes `Status: RO` for read mail).
 */

export type MailFacts = { messageId: string | null; receivedAt: string | null; seen: boolean };

/** The header block, with folded lines joined. */
const headerOf = (raw: string): string => {
  const end = raw.search(/\r?\n\r?\n/);
  return (end < 0 ? raw : raw.slice(0, end)).replace(/\r?\n[ \t]+/g, " ");
};

const field = (header: string, name: string): string | null =>
  header.match(new RegExp(`^${name}:[ \\t]*(.*)$`, "im"))?.[1]?.trim() ?? null;

/** Die Zone in Klammern vor dem Komma, nach dem readpst das Datum ein zweites Mal schreibt. */
const ZONE_BEFORE_COMMA = /\([A-Z]+\)\s*,/;

/** Das erste Datum: bis vor die Zone in Klammern, auf die ein Komma folgt. */
const firstDate = (value: string): string => {
  const zone = value.search(ZONE_BEFORE_COMMA);
  return zone < 0 ? value : value.slice(0, zone).trimEnd();
};

/**
 * Ohne den Kommentar in Klammern am Ende (RFC 5322 §3.2.2), etwa "(PST)": Er beginnt mit der
 * ersten öffnenden Klammer nach der vorletzten schließenden.
 */
const withoutComment = (value: string): string => {
  const text = value.trimEnd();
  if (!text.endsWith(")")) return value;
  const open = text.indexOf("(", text.slice(0, -1).lastIndexOf(")") + 1);
  return open < 0 ? value : text.slice(0, open).trimEnd();
};

/** RFC 5322 dates; readpst sometimes writes the date twice, separated by a comma. */
const parseDate = (value: string | null): string | null => {
  if (!value) return null;
  const time = Date.parse(withoutComment(firstDate(value)));
  return Number.isNaN(time) ? null : new Date(time).toISOString().replace(/\.\d{3}Z$/, "Z");
};

export const mailFacts = (raw: string): MailFacts => {
  const header = headerOf(raw);
  return {
    messageId: field(header, "Message-ID")?.replace(/^<|>$/g, "") || null,
    receivedAt: parseDate(field(header, "Date")),
    seen: /R/.test(field(header, "Status") ?? ""),
  };
};
