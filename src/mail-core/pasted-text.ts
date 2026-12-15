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

const LIST_ITEM = /^([ \t]*)(?:([-*+•–])|(\d{1,9})[.)])[ \t]+(.*)$/;
const FENCE = /^[ \t]*(```|~~~)/;
const HEADING = /^#{1,6}[ \t]+(.+?)[ \t#]*$/;
/** Two levels apart: Markdown nests by two to four spaces, a tab counts as four. */
const NESTED = 2;

const width = (space: string) => space.replace(/\t/g, "    ").length;

const parse = (text: string): Block[] => {
  const blocks: Block[] = [];
  let paragraph: string[] | null = null;
  let lists: List[] = [];
  let afterBlank = false;
  let fenced = false;

  const addItem = (indent: number, ordered: boolean, start: number, line: string) => {
    while (lists.length && lists.at(-1)!.indent > indent) lists.pop();
    const level = lists.at(-1);
    const sameLevel = level && indent - level.indent < NESTED;
    if (sameLevel && level.ordered === ordered) {
      level.items.push({ lines: [line], children: [] });
      return;
    }
    if (sameLevel) lists.pop();
    const list: List = { ordered, start, indent, items: [{ lines: [line], children: [] }] };
    const parent = lists.at(-1);
    if (parent) parent.items.at(-1)!.children.push(list);
    else blocks.push(list);
    lists.push(list);
  };

  for (const line of text.replace(/\r\n?/g, "\n").split("\n")) {
    // Code between ``` stays line by line as it is (CommonMark 0.31, 4.5 Fenced code blocks).
    const fence = FENCE.test(line);
    if (fenced || fence) {
      if (fence) fenced = !fenced;
      if (!paragraph) {
        lists = [];
        paragraph = [];
        blocks.push({ kind: "paragraph", lines: paragraph });
      }
      paragraph.push(line);
      afterBlank = false;
      continue;
    }
    const blank = line.trim() === "";
    const item = blank ? null : LIST_ITEM.exec(line);
    const heading = blank || item ? null : HEADING.exec(line);
    if (blank) {
      paragraph = null;
      afterBlank = true;
      continue;
    }
    if (item) {
      paragraph = null;
      addItem(width(item[1]!), !item[2], Number(item[3] ?? 1), item[4]!);
    } else if (heading) {
      paragraph = null;
      lists = [];
      blocks.push({ kind: "heading", text: heading[1]! });
    } else if (lists.length && (!afterBlank || width(/^\s*/.exec(line)![0]) >= NESTED)) {
      // More of the item above: a long line broken in two, or a second paragraph indented below.
      lists.at(-1)!.items.at(-1)!.lines.push(line.trim());
    } else if (paragraph) {
      paragraph.push(line);
    } else {
      lists = [];
      paragraph = [line];
      blocks.push({ kind: "paragraph", lines: paragraph });
    }
    afterBlank = false;
  }
  return blocks;
};

/** One line: Markdown's bold and links, and the spaces it was laid out with kept. */
const inline = (line: string) =>
  escapeHtml(line.trimEnd())
    .replace(/\*\*(?=\S)(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2">$1</a>')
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
