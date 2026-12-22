import { describe, expect, it } from "vitest";
import { cpuTime } from "@/lib/cpu-time";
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

  it("reads a heading up to the #s it closes with; a line of #s and spaces alone is text", () => {
    // CommonMark 0.31, 4.2 ATX headings: "## foo ##" ist die Überschrift "foo".
    expect(pastedTextHtml("## Stand ##\n#   a # b  # \n### #\n#  ")).toBe(
      "<p><strong>Stand</strong></p><p><strong>a # b</strong></p><p>### #<br>#</p>",
    );
  });

  it("closes a heading only with #s after a space, so C# keeps its own", () => {
    // CommonMark 0.31, 4.2: "The closing sequence must be preceded by a space or tab", dort ist
    // "# foo#" die Überschrift "foo#"; "# # #" ist danach "#".
    expect(pastedTextHtml("## Arbeiten mit C#\n# F# ##\n# # #")).toBe(
      "<p><strong>Arbeiten mit C#</strong></p><p><strong>F#</strong></p><p><strong>#</strong></p>",
    );
  });

  it("takes a line separator (U+2028) as a character of its line", () => {
    // CommonMark 0.31, 2.1 Characters and lines: Eine Zeile endet nur an LF oder CR.
    expect(pastedTextHtml("# a\u2028b\n- c\u2028d")).toBe(
      "<p><strong>a\u2028b</strong></p><ul><li><p>c\u2028d</p></li></ul>",
    );
  });

  it("links the innermost brackets, and a target with one pair of parentheses", () => {
    // CommonMark 0.31, 6.3 Links: Der Linktext enthält keine einzelne eckige Klammer, das Ziel
    // runde nur als Paar ("[link](foo(and(bar))" ist dort kein Link).
    expect(pastedTextHtml("Feld [0 und [Haben](https://haben.app/x)\nmehr")).toBe(
      '<p>Feld [0 und <a href="https://haben.app/x">Haben</a><br>mehr</p>',
    );
    expect(pastedTextHtml("[Merkur](https://de.wikipedia.org/wiki/Merkur_(Planet)#Aufbau)\n")).toBe(
      '<p><a href="https://de.wikipedia.org/wiki/Merkur_(Planet)#Aufbau">Merkur</a></p>',
    );
    expect(pastedTextHtml("[a](https://x.test/(b)\nmehr")).toBe(
      "<p>[a](https://x.test/(b)<br>mehr</p>",
    );
  });

  it("links a target with several and with nested pairs of parentheses", () => {
    // CommonMark 0.31, 6.3 Links: "Any number of parentheses are allowed without escaping, as long
    // as they are balanced"; "[link](foo(and(bar)))" ist dort ein Link auf "foo(and(bar))".
    expect(pastedTextHtml("[a](https://x.test/A_(b)_(c))\n[b](https://x.test/foo(and(bar)))")).toBe(
      '<p><a href="https://x.test/A_(b)_(c)">a</a><br><a href="https://x.test/foo(and(bar))">b</a></p>',
    );
    // Ebenda: "at least three levels of nesting should be supported".
    expect(pastedTextHtml("[a](https://x.test/a(b(c(d))e))")).toBe(
      '<p><a href="https://x.test/a(b(c(d))e)">a</a></p>',
    );
    expect(pastedTextHtml("[a](https://x.test/foo(and(bar))\nmehr")).toBe(
      "<p>[a](https://x.test/foo(and(bar))<br>mehr</p>",
    );
  });

  it("links a target with up to 50 pairs of parentheses, and the rest of the line in any case", () => {
    const line = (pairs: number) => `[a](https://x.test/${"()".repeat(pairs)}) [b](https://y.test)`;
    const b = '<a href="https://y.test">b</a></p>';
    expect(pastedTextHtml(line(50))).toBe(
      `<p><a href="https://x.test/${"()".repeat(50)}">a</a> ${b}`,
    );
    // Verglichen wird das Ende: Eine Abweichung in 8 Mio. Zeichen kann niemand lesen.
    for (const pairs of [4_000_000, 51]) {
      const html = pastedTextHtml(line(pairs));
      expect(html.slice(0, 22)).toBe("<p>[a](https://x.test/");
      expect(html.slice(-b.length - 4)).toBe(`()) ${b}`);
    }
  });

  // Geprüft wird ein Verhältnis, nicht die Dauer: Eine Zeile dieser Art kostet etwa so viel
  // CPU-Zeit wie eine gleich lange Zeile Text (gemessen das Ein- bis Fünffache); die Grenze ist
  // das Zwanzigfache.
  it.each([
    ["a heading with spaces before its last word", `# a${" ".repeat(2000)}x`],
    ["a heading of spaces and a line separator", `#${" ".repeat(300)}\u2028`],
    ["a list item of spaces and a line separator", `-${" ".repeat(2000)}\u2028`],
    ["opening brackets", "[".repeat(2000)],
    ["links without the end of their target", "[x](http://a".repeat(500)],
    ["links with an open parenthesis in their target", "[x](http://a(b".repeat(500)],
    ["pairs of parentheses in a target that does not end", `[x](http://a${"()".repeat(2000)}`],
    ["a heading of #s and spaces before its last word", `#${" ##".repeat(1000)}x`],
  ])(
    "reads a line of %s in about the time of a line of text as long",
    (_, line) => {
      const text = (one: string) => `${one}\n`.repeat(100);
      const [odd, plain] = [text(line), text("a".repeat(line.length))];
      const cost = cpuTime(() => pastedTextHtml(odd)) / cpuTime(() => pastedTextHtml(plain));
      expect(cost).toBeLessThan(20);
    },
    30_000,
  );

  it("nests lists 32 levels deep and keeps deeper items on the last level", () => {
    const deep = (levels: number) =>
      Array.from({ length: levels }, (_, level) => `${"  ".repeat(level)}- ${level}`).join("\n");
    const opened = (html: string) => html.match(/<ul>/g)?.length;
    expect(opened(pastedTextHtml(deep(32)))).toBe(32);
    expect(opened(pastedTextHtml(deep(40)))).toBe(32);
    expect(pastedTextHtml(deep(40))).toContain("<li><p>31</p></li><li><p>32</p></li>");
    expect(pastedTextHtml(`${deep(2000)}\n- wieder außen`)).toMatch(
      /<\/ul><\/li><li><p>wieder außen<\/p><\/li><\/ul>$/,
    );
  });
});
