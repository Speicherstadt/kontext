/**
 * Conversations without changing the list: the mails of a thread around the one being read (what
 * came before, what answered it since), who of the team answered a mail in a shared mailbox, and
 * the quoted original below a reply, to fold away when the earlier mails are right there. Pure;
 * the thread is JMAP's (RFC 8621 §3), across all folders of one account.
 */
import type { EmailSummary } from "@/model/jmap";

export type ThreadMail = Pick<
  EmailSummary,
  "id" | "from" | "subject" | "receivedAt" | "preview" | "mailboxIds" | "keywords"
>;

const time = (mail: Pick<EmailSummary, "receivedAt">) => Date.parse(mail.receivedAt);

/**
 * The other mails of the conversation, oldest first, split at the one being read. Drafts and
 * what lies in the trash or spam (`hidden`) do not count.
 */
export const aroundMail = <T extends ThreadMail>(
  thread: T[],
  current: Pick<EmailSummary, "id" | "receivedAt">,
  hidden: string[],
): { earlier: T[]; later: T[] } => {
  const counted = thread
    .filter((mail) => mail.id !== current.id && !mail.keywords.$draft)
    .filter((mail) => !Object.keys(mail.mailboxIds).some((id) => hidden.includes(id)))
    .sort((a, b) => time(a) - time(b));
  return {
    earlier: counted.filter((mail) => time(mail) <= time(current)),
    later: counted.filter((mail) => time(mail) > time(current)),
  };
};

/** "Jonas Weber (Weber Haustechnik)" → "Jonas Weber": who of the team, without the mailbox. */
export const personOf = (name: string): string => name.replace(/\s*\([^)]*\)\s*$/, "").trim();

/**
 * Who answered a mail, and when: the latest mail of its conversation in the Sent folder after
 * it (in a shared mailbox, a colleague's answer as the mailbox).
 */
export const answeredBy = (
  thread: ThreadMail[],
  mail: Pick<EmailSummary, "id" | "receivedAt">,
  sentId: string | undefined,
): { name: string; at: string } | null => {
  if (!sentId) return null;
  const reply = thread
    .filter((other) => other.mailboxIds[sentId] && time(other) > time(mail))
    .sort((a, b) => time(b) - time(a))[0];
  if (!reply) return null;
  const sender = reply.from?.[0];
  return { name: personOf(sender?.name || sender?.email || ""), at: reply.receivedAt };
};

/** Where a quoted original begins, as mail programs mark it. */
const QUOTE_START = [
  ".gmail_quote",
  "#divRplyFwdMsg",
  "#appendonsend",
  ".moz-cite-prefix",
  'blockquote[type="cite"]',
  "blockquote",
];

/** The line before the quote: "Am 24.10.2026 um 09:31 schrieb Markus Hoffmann:". */
const ATTRIBUTION = /\b(schrieb|wrote|a écrit)\b.*:\s*$/i;

/** Whether a line introduces the quote below it. */
export const isAttribution = (line: string): boolean => ATTRIBUTION.test(line);

const hasText = (html: string) =>
  html
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .trim() !== "";

/** Das erste Element nach der Reihenfolge in QUOTE_START, nicht das erste im Text. */
const quoteStart = (body: HTMLElement): Element | null => {
  for (const selector of QUOTE_START) {
    const found = body.querySelector(selector);
    if (found) return found;
  }
  return null;
};

/** Das äußerste Element unter dem body, das mit `found` beginnt (es selbst eingeschlossen). */
const outermostBelow = (found: Element, body: HTMLElement): Element => {
  // let: Cursor nach oben, solange das Element das erste unter seinen Geschwistern ist; die
  // Schleife liest klarer als ein Selektor für `closest`.
  let start = found;
  while (start.parentElement && start.parentElement !== body && !start.previousElementSibling) {
    start = start.parentElement;
  }
  return start;
};

/**
 * The reply and the quote below it, split. No split when nothing is quoted or the mail is nothing
 * but the quote (a forward).
 */
export const splitQuote = (html: string): { main: string; quote: string | null } => {
  if (typeof DOMParser === "undefined") return { main: html, quote: null };
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, "text/html");
  const found = quoteStart(doc.body);
  if (!found) return { main: html, quote: null };
  // From the quote's outermost element below the body, and with the attribution line.
  const outermost = outermostBelow(found, doc.body);
  const before = outermost.previousElementSibling;
  const attributed = before && isAttribution(before.textContent ?? "") ? before : outermost;
  const start =
    attributed.previousElementSibling?.tagName === "HR"
      ? attributed.previousElementSibling
      : attributed;
  const siblings = [...(start.parentElement?.children ?? [start])];
  const quote = siblings.slice(siblings.indexOf(start));
  const quoteHtml = quote.map((node) => node.outerHTML).join("");
  for (const node of quote) node.remove();
  const main = doc.body.innerHTML;
  return hasText(main) ? { main, quote: quoteHtml } : { main: html, quote: null };
};

/** The same for a text mail: from the attribution line or the first block of "> " lines. */
export const splitTextQuote = (text: string): { main: string; quote: string | null } => {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const at = lines.findIndex((line) => line.startsWith(">") || isAttribution(line));
  if (at < 0) return { main: text, quote: null };
  const main = lines.slice(0, at).join("\n").trimEnd();
  return main ? { main, quote: lines.slice(at).join("\n") } : { main: text, quote: null };
};

/**
 * What the user wrote around the quotes of a mail being written, above, between and below them;
 * nothing for a reply without a word of its own. The editor keeps quotes as `blockquote` only.
 */
export const outsideQuotes = (html: string): string => {
  if (typeof DOMParser === "undefined") return html;
  const { body } = new DOMParser().parseFromString(`<body>${html}</body>`, "text/html");
  for (const quote of body.querySelectorAll("blockquote")) {
    const before = quote.previousElementSibling;
    if (before && isAttribution(before.textContent ?? "")) before.remove();
    quote.remove();
  }
  return body.innerHTML;
};
