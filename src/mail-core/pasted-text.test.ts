import { describe, expect, it } from "vitest";
import { pastedTextHtml } from "@/mail-core/pasted-text";

describe("pastedTextHtml", () => {
  it("ends a paragraph at a blank line and keeps a single line break, as Gmail does", () => {
    expect(pastedTextHtml("Hallo Stefan,\n\ndanke!\nBis morgen\n\n\nTristan")).toBe(
      "<p>Hallo Stefan,</p><p>danke!<br>Bis morgen</p><p>Tristan</p>",
    );
  });

  it("makes lines with a dash or a bullet a list", () => {
    expect(pastedTextHtml("Was es schon gibt:\n\n- Kontostand\n* Vorschau\n• Steuern")).toBe(
      "<p>Was es schon gibt:</p><ul><li><p>Kontostand</p></li><li><p>Vorschau</p></li>" +
        "<li><p>Steuern</p></li></ul>",
    );
  });

  it("starts a list right under a line of text, without a blank line between", () => {
    expect(pastedTextHtml("Geplant:\n- Szenarien\n- Budget")).toBe(
      "<p>Geplant:</p><ul><li><p>Szenarien</p></li><li><p>Budget</p></li></ul>",
    );
  });

  it("numbers a numbered list from where it starts", () => {
    expect(pastedTextHtml("1. eins\n2) zwei")).toBe(
      "<ol><li><p>eins</p></li><li><p>zwei</p></li></ol>",
    );
    expect(pastedTextHtml("3. drei\n4. vier")).toMatch(/^<ol start="3">/);
  });

  it("nests a list by its indentation and comes back out", () => {
    expect(pastedTextHtml("- a\n  - a1\n    1. tief\n- b")).toBe(
      "<ul><li><p>a</p><ul><li><p>a1</p><ol><li><p>tief</p></li></ol></li></ul></li>" +
        "<li><p>b</p></li></ul>",
    );
  });

  it("keeps a list with blank lines between its items as one list", () => {
    expect(pastedTextHtml("- a\n\n- b")).toBe("<ul><li><p>a</p></li><li><p>b</p></li></ul>");
  });

  it("adds a line under an item to it and ends the list at the next paragraph", () => {
    expect(pastedTextHtml("- erste Zeile\n  zweite Zeile\n\nDanach")).toBe(
      "<ul><li><p>erste Zeile<br>zweite Zeile</p></li></ul><p>Danach</p>",
    );
  });

  it("reads Markdown headings, bold and links", () => {
    expect(pastedTextHtml("## Stand\n**fest** siehe [Haben](https://haben.app/x)")).toBe(
      '<p><strong>Stand</strong></p><p><strong>fest</strong> siehe <a href="https://haben.app/x">Haben</a></p>',
    );
  });

  it("writes markup as text and keeps the spaces it was laid out with", () => {
    expect(pastedTextHtml('<b>"x"</b> & y')).toBe(
      "<p>&lt;b&gt;&quot;x&quot;&lt;/b&gt; &amp; y</p>",
    );
    expect(pastedTextHtml("  a   b")).toBe("<p>\u00a0\u00a0a\u00a0\u00a0\u00a0b</p>");
  });

  it("leaves a dash inside a line and a number without a space as text", () => {
    expect(pastedTextHtml("-5 Grad - kalt\n2026.12.08")).toBe(
      "<p>-5 Grad - kalt<br>2026.12.08</p>",
    );
  });

  it("leaves the lines of a fenced code block as they are", () => {
    expect(pastedTextHtml("So geht es:\n\n```bash\n# Abhängigkeiten\n- bun install\n```")).toBe(
      "<p>So geht es:</p><p>```bash<br># Abhängigkeiten<br>- bun install<br>```</p>",
    );
  });

  it("keeps a tab as the room it takes", () => {
    expect(pastedTextHtml("Name\tBetrag")).toBe("<p>Name\u00a0\u00a0\u00a0\u00a0Betrag</p>");
  });

  it("starts a new list where a list of the other kind follows at the same level", () => {
    expect(pastedTextHtml("- a\n1. b")).toBe(
      "<ul><li><p>a</p></li></ul><ol><li><p>b</p></li></ol>",
    );
    expect(pastedTextHtml("- a\n  - b\n  1. c")).toBe(
      "<ul><li><p>a</p><ul><li><p>b</p></li></ul><ol><li><p>c</p></li></ol></li></ul>",
    );
  });

  it("ends the list at a heading, at a paragraph after a blank line and at a code block", () => {
    expect(pastedTextHtml("- a\n## Titel\nText")).toBe(
      "<ul><li><p>a</p></li></ul><p><strong>Titel</strong></p><p>Text</p>",
    );
    expect(pastedTextHtml("- a\n\nText\nmehr")).toBe(
      "<ul><li><p>a</p></li></ul><p>Text<br>mehr</p>",
    );
    expect(pastedTextHtml("- a\n```\nx\n```\nText")).toBe(
      "<ul><li><p>a</p></li></ul><p>```<br>x<br>```<br>Text</p>",
    );
  });

  it("starts a new paragraph after a heading", () => {
    expect(pastedTextHtml("Text\n## Titel\nmehr")).toBe(
      "<p>Text</p><p><strong>Titel</strong></p><p>mehr</p>",
    );
  });

  it("puts a code block after a list in a paragraph of its own", () => {
    expect(pastedTextHtml("Text\n- a\n```\ncode\n```")).toBe(
      "<p>Text</p><ul><li><p>a</p></li></ul><p>```<br>code<br>```</p>",
    );
  });

  it("keeps a line right under an indented second paragraph in the item", () => {
    expect(pastedTextHtml("- a\n\n  b\nc")).toBe("<ul><li><p>a<br>b<br>c</p></li></ul>");
  });
});
