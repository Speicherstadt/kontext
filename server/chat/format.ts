/**
 * A deliberately small, safe subset of Markdown for messages marked `format: "markdown"`:
 * `**fett**`, `_kursiv_`, lines with "- " as a list, `[Text](URL)`. Pure and without imports from
 * the app, so the server can use it for the previews too (server/chat/chat.ts). Older messages
 * have no mark and go the old way (`segments` in chat.ts).
 *
 * Links and mentions are found first and are fixed building blocks: bold and italic may enclose
 * them, but never cut them or act inside a URL.
 */

type Style = { bold: boolean; italic: boolean };

export type InlinePart = Style &
  (
    | { kind: "text"; text: string }
    | { kind: "link"; text: string; href: string }
    | { kind: "mention"; text: string; id: string }
  );

export type FormatBlock =
  | { kind: "paragraph"; lines: InlinePart[][] }
  | { kind: "list"; items: InlinePart[][] };

/** "@Anna" or "@Anna Weber", with the person it names (`mentionTokens` in chat.ts). */
export type MentionToken = { id: string; token: string };

type Atom =
  | { kind: "link"; text: string; href: string }
  | { kind: "mention"; text: string; id: string };

const AUTO_URL = /https?:\/\/[^\s<>"]+/g;
const MARKDOWN_LINK = /\[([^\]\n]+)]\(([^\s)]+)\)/g;
/** Bis vor die Satzzeichen und Marken am Ende: Sie beenden den Satz oder die Marke, nicht den Link. */
const BEFORE_TRAILING = /^.*[^.,;:!?)\]*_]/;
/** Stands in the text for the next link or mention while bold and italic are looked for. */
const ATOM = "\u0000";

/** The address is parsed before its scheme is accepted; no user supplied HTML reaches the page. */
export const safeChatHref = (value: string): string | null => {
  try {
    const url = new URL(value);
    return ["http:", "https:", "mailto:"].includes(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
};

type MentionAt = MentionToken & { at: number };

/** Die Erwähnung, die ab `from` zuerst im Text steht; bei gleicher Stelle die frühere der Liste. */
const nextMention = (text: string, from: number, mentions: MentionToken[]): MentionAt | null =>
  mentions.reduce<MentionAt | null>((first, mention) => {
    const at = text.indexOf(mention.token, from);
    return at >= 0 && (!first || at < first.at) ? { at, ...mention } : first;
  }, null);

type Found = { at: number; length: number; atom: Atom | null };
/** Der erste Baustein einer Art ab `from`; null: ab dort kommt keiner mehr. */
type Search = (from: number) => Found | null;

/** Ein Link mit dem Text `text`; eine Adresse, die kein Link sein darf, bleibt ohne Baustein. */
const linkAt = (at: number, length: number, text: string, address: string): Found => {
  const href = safeChatHref(address);
  return { at, length, atom: href ? { kind: "link", text, href } : null };
};

/** Die Suchen nach Link, Adresse und Erwähnung; bei gleicher Stelle gilt diese Reihenfolge. */
const searchesIn = (text: string, mentions: MentionToken[]): Search[] => [
  (from) => {
    MARKDOWN_LINK.lastIndex = from;
    const markdown = MARKDOWN_LINK.exec(text);
    return markdown && linkAt(markdown.index, markdown[0].length, markdown[1]!, markdown[2]!);
  },
  (from) => {
    AUTO_URL.lastIndex = from;
    const automatic = AUTO_URL.exec(text);
    if (!automatic) return null;
    // Die Adresse beginnt mit "http", also trifft das Muster immer.
    const raw = BEFORE_TRAILING.exec(automatic[0])![0];
    return linkAt(automatic.index, raw.length, raw, raw);
  },
  (from) => {
    const mention = nextMention(text, from, mentions);
    const atom: Atom | null = mention && { kind: "mention", text: mention.token, id: mention.id };
    return mention && { at: mention.at, length: mention.token.length, atom };
  },
];

/**
 * Die Suche, die sich ihren Fund merkt, bis die Zeile an ihm vorbei ist: Der erste Treffer ab
 * `from` ist auch der erste ab jeder Stelle bis zu seinem Anfang, und ohne Treffer folgt keiner.
 */
const remembered = (search: Search): Search => {
  // let: der letzte Fund dieser Art über die Schritte einer Zeile hinweg; undefined: nie gesucht.
  let last: Found | null | undefined;
  return (from) => {
    if (last === undefined || (last && last.at < from)) last = search(from);
    return last;
  };
};

/** The line with each link and mention replaced by one `ATOM`, and those in the order they came. */
const withAtoms = (line: string, mentions: MentionToken[]): { flat: string; atoms: Atom[] } => {
  // A NUL cannot be typed; it must not pose as a building block.
  const text = line.replaceAll(ATOM, "�");
  const kinds = searchesIn(text, mentions).map(remembered);
  const atoms: Atom[] = [];
  // let: Die Zeile ohne ihre Bausteine wächst mit jedem Fund um das Stück davor.
  let flat = "";
  // let: Cursor der Suche nach dem nächsten Baustein; die Schleife liest klarer als Rekursion.
  let at = 0;
  while (at < text.length) {
    const found = kinds
      .map((next) => next(at))
      .filter((candidate) => candidate !== null)
      .sort((a, b) => a.at - b.at)[0];
    if (!found) break;
    flat += text.slice(at, found.at);
    // Not allowed as a link (javascript:, data:, …): stays as typed.
    if (found.atom) {
      atoms.push(found.atom);
      flat += ATOM;
    } else {
      flat += text.slice(found.at, found.at + found.length);
    }
    at = found.at + found.length;
  }
  return { flat: flat + text.slice(at), atoms };
};

const isWordChar = (char: string | undefined) => char !== undefined && /[\p{L}\p{N}_]/u.test(char);
const isSpace = (char: string | undefined) => char === undefined || /\s/.test(char);

type Span = { start: number; end: number; mark: "**" | "_" };

/** The end of a bold span opened at `start`: closing `**` right after something that is no space. */
const boldEnd = (text: string, start: number): number => {
  if (isSpace(text[start + 2])) return -1;
  // let: Cursor der Suche nach dem schließenden `**`; sie endet am ersten Treffer.
  for (let at = start + 3; at < text.length - 1; at++) {
    if (text.startsWith("**", at) && !isSpace(text[at - 1])) return at + 2;
  }
  return -1;
};

/** Italic opens after a non-word and closes before one, so "rechnung_2026_final.pdf" stays text. */
const italicEnd = (text: string, start: number): number => {
  if (isWordChar(text[start - 1]) || isSpace(text[start + 1]) || text[start + 1] === "_") return -1;
  // let: Cursor der Suche nach dem schließenden `_`; sie endet am ersten Treffer.
  for (let at = start + 2; at < text.length; at++) {
    if (text[at] === "_" && !isSpace(text[at - 1]) && !isWordChar(text[at + 1])) return at + 1;
  }
  return -1;
};

const nextSpan = (text: string, from: number): Span | null => {
  // let: Cursor der Suche nach der ersten Marke, die auch wieder schließt.
  for (let start = from; start < text.length; start++) {
    if (text.startsWith("**", start)) {
      const end = boldEnd(text, start);
      if (end >= 0) return { start, end, mark: "**" };
    } else if (text[start] === "_") {
      const end = italicEnd(text, start);
      if (end >= 0) return { start, end, mark: "_" };
    }
  }
  return null;
};

/** Bold and italic over the flat text; each `ATOM` takes the next of `atoms` (left to right). */
const emphasis = (
  text: string,
  style: Style,
  atoms: Atom[],
  used: { count: number },
): InlinePart[] => {
  const parts: InlinePart[] = [];
  const plain = (chunk: string) =>
    chunk.split(ATOM).forEach((piece, index) => {
      if (index) parts.push({ ...atoms[used.count++]!, ...style });
      if (piece) parts.push({ kind: "text", text: piece, ...style });
    });
  // let: Cursor hinter der letzten Spanne; eine Schleife liest hier klarer als Rekursion.
  let at = 0;
  while (at < text.length) {
    const span = nextSpan(text, at);
    if (!span) {
      plain(text.slice(at));
      break;
    }
    plain(text.slice(at, span.start));
    const inner = text.slice(span.start + span.mark.length, span.end - span.mark.length);
    const marked = span.mark === "**" ? { ...style, bold: true } : { ...style, italic: true };
    parts.push(...emphasis(inner, marked, atoms, used));
    at = span.end;
  }
  return parts;
};

const inline = (line: string, mentions: MentionToken[]): InlinePart[] => {
  const { flat, atoms } = withAtoms(line, mentions);
  return emphasis(flat, { bold: false, italic: false }, atoms, { count: 0 });
};

/** Paragraphs and "- " lists; unsupported or unfinished syntax deliberately remains text. */
export const formatChatText = (text: string, mentions: MentionToken[]): FormatBlock[] => {
  const blocks: FormatBlock[] = [];
  for (const line of text.split("\n")) {
    const last = blocks.at(-1);
    if (line.startsWith("- ")) {
      const item = inline(line.slice(2), mentions);
      if (last?.kind === "list") last.items.push(item);
      else blocks.push({ kind: "list", items: [item] });
    } else if (last?.kind === "paragraph") {
      last.lines.push(inline(line, mentions));
    } else {
      blocks.push({ kind: "paragraph", lines: [inline(line, mentions)] });
    }
  }
  return blocks;
};

/**
 * The text as the previews show it (channel list, notifications, search, announcements): without
 * the marks, a link as its label, a list item without its dash. Mentions stay as typed.
 */
export const plainChatText = (text: string): string =>
  formatChatText(text, [])
    .flatMap((block) =>
      (block.kind === "list" ? block.items : block.lines).map((line) =>
        line.map((part) => part.text).join(""),
      ),
    )
    .join("\n");

export type TextSelection = { text: string; start: number; end: number };

const ordered = (start: number, end: number): [number, number] => [
  Math.min(start, end),
  Math.max(start, end),
];

/** The selection without the spaces and line breaks at its ends: a mark must touch a word. */
const withoutEdgeSpaces = (text: string, from: number, to: number): [number, number] => {
  // let: Cursor vom Anfang der Auswahl nach innen, bis kein Leerraum mehr kommt.
  let start = from;
  // let: Cursor vom Ende der Auswahl nach innen, höchstens bis `start`.
  let end = to;
  while (start < end && /\s/.test(text[start]!)) start++;
  while (end > start && /\s/.test(text[end - 1]!)) end--;
  return [start, end];
};

/** Whether the marks are part of the selection itself, at its two ends. */
const marksInside = (text: string, from: number, to: number, mark: string): boolean => {
  const inside = text.slice(from, to);
  return inside.length > mark.length * 2 && inside.startsWith(mark) && inside.endsWith(mark);
};

const marksAround = (text: string, from: number, to: number, mark: string): boolean =>
  text.slice(from - mark.length, from) === mark && text.slice(to, to + mark.length) === mark;

/** Whether the selection is already in the marks, around it or at its two ends. */
export const isWrapped = (text: string, start: number, end: number, mark: string): boolean => {
  const [from, to] = withoutEdgeSpaces(text, ...ordered(start, end));
  return from !== to && (marksInside(text, from, to, mark) || marksAround(text, from, to, mark));
};

/** Puts the marks around a non-empty selection or takes them off again; the words stay selected. */
export const wrapSelection = (
  text: string,
  start: number,
  end: number,
  mark: string,
): TextSelection => {
  const [from, to] = withoutEdgeSpaces(text, ...ordered(start, end));
  if (from === to) return { text, start, end };
  if (!isWrapped(text, from, to, mark)) {
    return {
      text: `${text.slice(0, from)}${mark}${text.slice(from, to)}${mark}${text.slice(to)}`,
      start: from + mark.length,
      end: to + mark.length,
    };
  }
  const open = marksInside(text, from, to, mark) ? from : from - mark.length;
  const close = open + (to - from) + (open === from ? 0 : mark.length * 2);
  return {
    text: `${text.slice(0, open)}${text.slice(open + mark.length, close - mark.length)}${text.slice(close)}`,
    start: open,
    end: close - mark.length * 2,
  };
};

const LIST_MARK = "- ";

/** The whole lines the selection touches (a selection ending right after a line break stops there). */
const touchedLines = (text: string, from: number, to: number) => {
  const last = to > from && text[to - 1] === "\n" ? to - 1 : to;
  const start = text.lastIndexOf("\n", from - 1) + 1;
  const breakAfter = text.indexOf("\n", last);
  return { start, end: breakAfter < 0 ? text.length : breakAfter };
};

/**
 * Where a position of the old text lies in the new one, when each line changes by `change` (the
 * list mark added or taken off); a position inside a taken-off mark goes to the start of the line.
 */
const movedPosition = (
  lines: string[],
  firstStart: number,
  position: number,
  change: (line: string) => number,
): number => {
  // let: Wo die laufende Zeile im alten Text beginnt; die Schleife endet an der Zeile der Stelle.
  let lineStart = firstStart;
  // let: Um wie viel die Zeilen davor den Text verschoben haben.
  let moved = 0;
  for (const line of lines) {
    const delta = change(line);
    const inLine = position - lineStart;
    if (inLine <= line.length) {
      return lineStart + moved + (delta > 0 ? delta + inLine : Math.max(0, inLine + delta));
    }
    moved += delta;
    lineStart += line.length + 1;
  }
  return position + moved;
};

/** Whether every selected, non-empty line is a list item already. */
export const isListed = (text: string, start: number, end: number): boolean => {
  const [from, to] = ordered(start, end);
  if (from === to) return false;
  const range = touchedLines(text, from, to);
  const filled = text
    .slice(range.start, range.end)
    .split("\n")
    .filter((line) => line);
  return filled.length > 0 && filled.every((line) => line.startsWith(LIST_MARK));
};

/** Makes every selected line a list item, or takes the marks off when all of them have one. */
export const listSelection = (text: string, start: number, end: number): TextSelection => {
  const [from, to] = ordered(start, end);
  if (from === to) return { text, start: from, end: to };
  const range = touchedLines(text, from, to);
  const lines = text.slice(range.start, range.end).split("\n");
  const remove = isListed(text, from, to);
  const change = (line: string) => {
    if (remove) return line.startsWith(LIST_MARK) ? -LIST_MARK.length : 0;
    return line && !line.startsWith(LIST_MARK) ? LIST_MARK.length : 0;
  };
  const changed = lines.map((line) => {
    const delta = change(line);
    if (delta < 0) return line.slice(LIST_MARK.length);
    return delta > 0 ? `${LIST_MARK}${line}` : line;
  });
  const position = (at: number) => movedPosition(lines, range.start, at, change);
  return {
    text: `${text.slice(0, range.start)}${changed.join("\n")}${text.slice(range.end)}`,
    start: position(from),
    end: position(to),
  };
};

/** The address as it goes into `[Text](address)`: a ")" would end the link early. */
const linkTarget = (url: string): string | null =>
  safeChatHref(url.trim())?.replaceAll(")", "%29") ?? null;

/** Whether a link can hold the text as its label. */
export const canLink = (label: string): boolean => label !== "" && !/[\]\n]/.test(label);

/** Makes a link of the selected text, with the address; the label stays selected. */
export const linkSelection = (
  text: string,
  start: number,
  end: number,
  url: string,
): TextSelection => {
  const [from, to] = ordered(start, end);
  const label = text.slice(from, to);
  const target = linkTarget(url);
  if (!canLink(label) || !target) return { text, start: from, end: to };
  return {
    text: `${text.slice(0, from)}[${label}](${target})${text.slice(to)}`,
    start: from + 1,
    end: from + 1 + label.length,
  };
};

/** What the bar's three buttons do to the selection. */
export const formatSelection = (
  text: string,
  start: number,
  end: number,
  kind: "strong" | "emphasis" | "list",
): TextSelection =>
  kind === "list"
    ? listSelection(text, start, end)
    : wrapSelection(text, start, end, kind === "strong" ? "**" : "_");
