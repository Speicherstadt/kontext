/**
 * Plain text pasted into the mail editor, as HTML. ProseMirror's own reading makes every line a
 * paragraph of its own and drops the blank lines, so a text copied from a chat or a text editor
 * comes out with a gap under each line and no gap between its sections. Here, as in Gmail, a blank
 * line ends a paragraph and a single line break stays one; lines that start like a list in Markdown
 * ("- ", "* ", "• ", "1. ") become a real list, with nested lists from their indentation, and the
 * Markdown of an answer from an AI assistant ("## Heading", "**bold**", "[text](url)") is read too.
 */

import { escapeHtml } from "@/lib/html";

type Item = { lines: string[]; children: List[] };
type List = { ordered: boolean; start: number; indent: number; items: Item[] };
type Block = { kind: "paragraph"; lines: string[] } | { kind: "heading"; text: string } | List;

/**
 * Mit `s` gehört jedes Zeichen bis zum Zeilenende zum Punkt, auch ein U+2028: Eine Zeile endet nur
 * an LF oder CR (CommonMark 0.31, 2.1 Characters and lines).
 */
const LIST_ITEM = /^([ \t]*)(?:([-*+•–])|(\d{1,9})[.)])[ \t]+(.*)$/s;
const FENCE = /^[ \t]*(```|~~~)/;
const HEADING = /^#{1,6}[ \t]+(.*)$/s;
/**
 * Die Rauten am Ende schließen eine Überschrift nur nach einem Leerzeichen oder Tab: "## Titel ##"
 * ist "Titel", "# C#" bleibt "C#" (CommonMark 0.31, 4.2 ATX headings).
 */
const CLOSING_HASHES = /(?:^|[ \t])#+[ \t]*$/;
/** Two levels apart: Markdown nests by two to four spaces, a tab counts as four. */
const NESTED = 2;
/**
 * So tief verschachteln Listen höchstens; ein Punkt, der weiter eingerückt ist, bleibt auf der
 * letzten Ebene. So bestimmt nicht die Einrückung eines Texts, wie tief das HTML und die Aufrufe
 * in listHtml verschachteln.
 */
const MAX_LEVELS = 32;

const width = (space: string) => space.replace(/\t/g, "    ").length;

/**
 * Der Stand nach jeder Zeile: die Blöcke bis hier, der Absatz, an den weitere Zeilen kommen, die
 * offenen Listen von außen nach innen, ob die Zeile davor leer war und ob ein Codeblock läuft.
 * Blöcke, Absätze und Listen wachsen mit push, der Rest ist je Zeile ein neuer Stand: ein neues
 * Array je Zeile machte das Einfügen eines langen Texts quadratisch.
 */
type State = {
  blocks: Block[];
  paragraph: string[] | null;
  lists: readonly List[];
  afterBlank: boolean;
  fenced: boolean;
};

/** Ein neuer Absatz mit `line` am Ende der Blöcke; seine Zeilen, an die weitere kommen. */
const openParagraph = (blocks: Block[], line: string): string[] => {
  const lines = [line];
  blocks.push({ kind: "paragraph", lines });
  return lines;
};

type ItemLine = { indent: number; ordered: boolean; start: number; line: string };

/** Ein Listenpunkt; die offenen Listen danach, die innerste zuletzt. */
const addItem = (
  blocks: Block[],
  open: readonly List[],
  { indent, ordered, start, line }: ItemLine,
): readonly List[] => {
  // Listen, die tiefer stehen als der Punkt, sind zu Ende.
  const lists = open.slice(0, open.findLastIndex((list) => list.indent <= indent) + 1);
  const level = lists.at(-1);
  const sameLevel = level && (indent - level.indent < NESTED || lists.length === MAX_LEVELS);
  if (sameLevel && level.ordered === ordered) {
    level.items.push({ lines: [line], children: [] });
    return lists;
  }
  const outer = sameLevel ? lists.slice(0, -1) : lists;
  const list: List = { ordered, start, indent, items: [{ lines: [line], children: [] }] };
  const parent = outer.at(-1);
  if (parent) parent.items.at(-1)!.children.push(list);
  else blocks.push(list);
  return [...outer, list];
};

/** Eine Zeile in einem Codeblock oder sein Zaun: sie bleibt, wie sie ist. */
const fencedLine = (state: State, line: string, fence: boolean): State => {
  const fenced = fence ? !state.fenced : state.fenced;
  if (state.paragraph) {
    state.paragraph.push(line);
    return { ...state, fenced, afterBlank: false };
  }
  const paragraph = openParagraph(state.blocks, line);
  return { ...state, paragraph, lists: [], fenced, afterBlank: false };
};

/** Eine Zeile Text: mehr vom Listenpunkt darüber, mehr vom Absatz oder ein neuer Absatz. */
const textLine = (state: State, line: string): State => {
  const { lists, paragraph, afterBlank } = state;
  if (lists.length && (!afterBlank || width(/^\s*/.exec(line)![0]) >= NESTED)) {
    // Mehr vom Punkt darüber: eine umbrochene lange Zeile oder ein eingerückter zweiter Absatz.
    lists.at(-1)!.items.at(-1)!.lines.push(line.trim());
    return { ...state, afterBlank: false };
  }
  if (paragraph) {
    paragraph.push(line);
    return { ...state, afterBlank: false };
  }
  return { ...state, lists: [], paragraph: openParagraph(state.blocks, line), afterBlank: false };
};

/** Der Text einer Überschrift; leer, wenn sie keinen hat oder die Zeile keine ist: Dann ist sie Text. */
const headingText = (line: string) => HEADING.exec(line)?.[1]?.replace(CLOSING_HASHES, "") ?? "";

const readLine = (state: State, line: string): State => {
  // Code zwischen ``` bleibt Zeile für Zeile unverändert (CommonMark 0.31, 4.5 Fenced code blocks).
  const fence = FENCE.test(line);
  if (state.fenced || fence) return fencedLine(state, line, fence);
  if (line.trim() === "") return { ...state, paragraph: null, afterBlank: true };
  const item = LIST_ITEM.exec(line);
  if (item) {
    const lists = addItem(state.blocks, state.lists, {
      indent: width(item[1]!),
      ordered: !item[2],
      start: Number(item[3] ?? 1),
      line: item[4]!,
    });
    return { ...state, paragraph: null, lists, afterBlank: false };
  }
  const heading = headingText(line);
  if (heading) {
    state.blocks.push({ kind: "heading", text: heading });
    return { ...state, paragraph: null, lists: [], afterBlank: false };
  }
  return textLine(state, line);
};

const parse = (text: string): Block[] =>
  text
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .reduce(readLine, { blocks: [], paragraph: null, lists: [], afterBlank: false, fenced: false })
    .blocks;

/**
 * So viele Klammerpaare liest ein Linkziel höchstens je Ebene, eine eigene Grenze: Die Suche merkt
 * sich jedes Paar, und ihr Speicher dafür ist begrenzt. Bei drei Ebenen sind es rund 130.000.
 */
const MAX_PAIRS = 50;
/**
 * Zeichen einer Adresse mit runden Klammern nur als Paaren, `levels` tief verschachtelt; mindestens
 * drei Ebenen verlangt CommonMark 0.31, 6.3 Links.
 */
const balanced = (levels: number): string =>
  levels === 0
    ? "[^\\s()]*"
    : `[^\\s()]*(?:\\(${balanced(levels - 1)}\\)[^\\s()]*){0,${MAX_PAIRS}}`;

/**
 * "[Text](https://…)": der Text ohne eckige Klammer, das Ziel ohne Leerraum, "…/Merkur_(Planet)"
 * ist ganz das Ziel. Text, Klammern und Zeichen dazwischen schließen sich aus, so wächst die Zeit
 * mit der Länge der Zeile.
 */
const LINK = new RegExp(`\\[([^\\][]+)\\]\\((https?://[^\\s()]${balanced(3)})\\)`, "g");

/** One line: Markdown's bold and links, and the spaces it was laid out with kept. */
const inline = (line: string) =>
  escapeHtml(line.trimEnd())
    .replace(/\*\*(?=\S)(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(LINK, '<a href="$2">$1</a>')
    .replace(/\t/g, "    ")
    .replace(/^ +| {2,}/g, (spaces) => "\u00a0".repeat(spaces.length));

const lines = (all: string[]) => all.map(inline).join("<br>");

const listHtml = (list: List): string => {
  const items = list.items
    .map((item) => `<li><p>${lines(item.lines)}</p>${item.children.map(listHtml).join("")}</li>`)
    .join("");
  if (!list.ordered) return `<ul>${items}</ul>`;
  return list.start === 1 ? `<ol>${items}</ol>` : `<ol start="${list.start}">${items}</ol>`;
};

const blockHtml = (block: Block) => {
  if (!("kind" in block)) return listHtml(block);
  if (block.kind === "heading") return `<p><strong>${inline(block.text)}</strong></p>`;
  return `<p>${lines(block.lines)}</p>`;
};

export const pastedTextHtml = (text: string) => parse(text).map(blockHtml).join("");
