import { describe, expect, it } from "vitest";
import { cpuTime } from "../../src/lib/cpu-time";
import {
  type FormatBlock,
  formatChatText,
  formatSelection,
  type InlinePart,
  isListed,
  isWrapped,
  linkSelection,
  listSelection,
  plainChatText,
  safeChatHref,
  wrapSelection,
} from "./format";

const anna = [
  { id: "anna", token: "@Anna Weber" },
  { id: "anna", token: "@Anna" },
];

const text = (value: string, bold = false, italic = false): InlinePart => ({
  kind: "text",
  text: value,
  bold,
  italic,
});
const link = (value: string, href: string, bold = false, italic = false): InlinePart => ({
  kind: "link",
  text: value,
  href,
  bold,
  italic,
});
const mention = (value: string, bold = false, italic = false): InlinePart => ({
  kind: "mention",
  text: value,
  id: "anna",
  bold,
  italic,
});

/** The parts of the first line of the first block. */
const line = (source: string): InlinePart[] => {
  const block = formatChatText(source, anna)[0];
  if (block?.kind !== "paragraph") throw new Error("kein Absatz");
  return block.lines[0]!;
};

describe("bold and italic", () => {
  it("formats **fett** and _kursiv_", () => {
    expect(line("**wichtig** und _dringend_ jetzt")).toEqual([
      text("wichtig", true),
      text(" und "),
      text("dringend", false, true),
      text(" jetzt"),
    ]);
  });

  it("lets one mark enclose the other", () => {
    expect(line("**sehr _dringend_ bitte**")).toEqual([
      text("sehr ", true),
      text("dringend", true, true),
      text(" bitte", true),
    ]);
  });

  it("takes _ only at word boundaries, so file names stay text", () => {
    expect(line("rechnung_2026_final.pdf")).toEqual([text("rechnung_2026_final.pdf")]);
    expect(line("snake_case_name und _echt_")).toEqual([
      text("snake_case_name und "),
      text("echt", false, true),
    ]);
  });

  it("closes _ only before a non-word, so _foo_bar stays text", () => {
    expect(line("_foo_bar")).toEqual([text("_foo_bar")]);
    expect(line("_foo_ bar")).toEqual([text("foo", false, true), text(" bar")]);
  });

  it("leaves unfinished or empty marks as text", () => {
    expect(line("**offen")).toEqual([text("**offen")]);
    expect(line("_offen")).toEqual([text("_offen")]);
    expect(line("zwei ** Sterne ** hier")).toEqual([text("zwei ** Sterne ** hier")]);
    expect(line("2 * 3 * 4")).toEqual([text("2 * 3 * 4")]);
    expect(line("____")).toEqual([text("____")]);
  });

  it("never marks across a line break", () => {
    const [block] = formatChatText("**eins\nzwei**", anna);
    expect(block).toEqual({
      kind: "paragraph",
      lines: [[text("**eins")], [text("zwei**")]],
    });
  });
});

describe("links and mentions are fixed building blocks", () => {
  it("makes **Wichtig @Anna bitte** bold as a whole", () => {
    expect(line("**Wichtig @Anna bitte**")).toEqual([
      text("Wichtig ", true),
      mention("@Anna", true),
      text(" bitte", true),
    ]);
  });

  it("lets bold and italic enclose a link", () => {
    expect(line("**siehe https://example.test/x**")).toEqual([
      text("siehe ", true),
      link("https://example.test/x", "https://example.test/x", true),
    ]);
    expect(line("_[Plan](https://example.test/p)_")).toEqual([
      link("Plan", "https://example.test/p", false, true),
    ]);
  });

  it("keeps each link and mention in its place, also in marks inside marks", () => {
    const [a, b] = ["https://example.test/a", "https://example.test/b"];
    expect(line(`${a} **@Anna _${b} x_ [C](${a})** @Anna`)).toEqual([
      link(a!, a!),
      text(" "),
      mention("@Anna", true),
      text(" ", true),
      link(b!, b!, true, true),
      text(" x", true, true),
      text(" ", true),
      link("C", a!, true),
      text(" "),
      mention("@Anna"),
    ]);
  });

  it("does not format inside a URL", () => {
    expect(line("https://example.test/a_b_c und https://example.test/_x_y")).toEqual([
      link("https://example.test/a_b_c", "https://example.test/a_b_c"),
      text(" und "),
      link("https://example.test/_x_y", "https://example.test/_x_y"),
    ]);
    expect(line("[Datei](https://example.test/_a_)")).toEqual([
      link("Datei", "https://example.test/_a_"),
    ]);
  });

  it("does not cut the label of a link or a mention", () => {
    expect(line("[a_b_c](https://example.test/x)")).toEqual([
      link("a_b_c", "https://example.test/x"),
    ]);
    expect(line("**@Anna Weber**")).toEqual([mention("@Anna Weber", true)]);
  });

  it("takes the mention that comes first in the text, whatever its place in the list", () => {
    const people = [
      { id: "bernd", token: "@Bernd Schulz" },
      { id: "anna", token: "@Anna" },
    ];
    expect(formatChatText("@Anna fragt @Bernd Schulz", people)).toEqual([
      {
        kind: "paragraph",
        lines: [
          [
            { kind: "mention", text: "@Anna", id: "anna", bold: false, italic: false },
            text(" fragt "),
            { kind: "mention", text: "@Bernd Schulz", id: "bernd", bold: false, italic: false },
          ],
        ],
      },
    ]);
  });

  it("keeps the punctuation after an automatic link outside", () => {
    expect(line("Siehe https://example.test/plan.pdf.")).toEqual([
      text("Siehe "),
      link("https://example.test/plan.pdf", "https://example.test/plan.pdf"),
      text("."),
    ]);
  });

  it("makes mailto: a link and every other scheme plain text", () => {
    expect(line("[Mail](mailto:anna@example.test)")).toEqual([
      link("Mail", "mailto:anna@example.test"),
    ]);
    for (const source of [
      "[klick](javascript:alert(1))",
      "[klick](data:text/html,hallo)",
      "[klick](ftp://example.test/x)",
    ]) {
      const parts = line(source);
      expect(parts.every((part) => part.kind === "text")).toBe(true);
      expect(parts.map((part) => part.text).join("")).toBe(source);
    }
  });

  it("allows only web and mail addresses", () => {
    expect(safeChatHref("https://example.test/plan")).toBe("https://example.test/plan");
    expect(safeChatHref("mailto:anna@example.test")).toBe("mailto:anna@example.test");
    expect(safeChatHref("javascript:alert(1)")).toBeNull();
    expect(safeChatHref("JaVaScRiPt:alert(1)")).toBeNull();
    expect(safeChatHref("data:text/html,hello")).toBeNull();
    expect(safeChatHref("beispiel.de")).toBeNull();
  });
});

/**
 * Wie oft `run` nach Links sucht (exec eines Musters mit `g`) und wie oft nach Erwähnungen
 * (indexOf).
 */
const searches = (run: () => unknown): { links: number; mentions: number } => {
  const { exec } = RegExp.prototype;
  const { indexOf } = String.prototype;
  const count = { links: 0, mentions: 0 };
  RegExp.prototype.exec = function (text) {
    if (this.global) count.links += 1;
    return exec.call(this, text);
  };
  String.prototype.indexOf = function (...found) {
    count.mentions += 1;
    return indexOf.apply(this, found);
  };
  try {
    run();
  } finally {
    RegExp.prototype.exec = exec;
    String.prototype.indexOf = indexOf;
  }
  return count;
};

describe("a line with many building blocks", () => {
  it("takes links, addresses and mentions in the order they come", () => {
    expect(
      line("@Anna [Plan](https://a.test/p) https://b.test/x, @Anna Weber https://c.test"),
    ).toEqual([
      mention("@Anna"),
      text(" "),
      link("Plan", "https://a.test/p"),
      text(" "),
      link("https://b.test/x", "https://b.test/x"),
      text(", "),
      mention("@Anna Weber"),
      text(" "),
      link("https://c.test", "https://c.test/"),
    ]);
  });

  // Gezählt werden die Suchen: Ein Fund gilt, bis die Zeile an ihm vorbei ist, also sucht jede Art
  // einmal je eigenem Fund und einmal ohne.
  it("looks for the next link once per link, however many mentions come before it", () => {
    const source = `${"@Anna ".repeat(300)}[Plan](https://a.test/p) https://b.test/x`;
    const parts: InlinePart[] = [];
    const counted = searches(() => parts.push(...line(source)));
    expect(parts.slice(-3)).toEqual([
      link("Plan", "https://a.test/p"),
      text(" "),
      link("https://b.test/x", "https://b.test/x"),
    ]);
    expect(parts.filter((part) => part.kind === "mention")).toHaveLength(300);
    expect(counted.links).toBeLessThan(10);
  });

  it("looks for the next mention once per mention, however many addresses come before it", () => {
    const source = `${"https://a.test/x ".repeat(300)}@Anna`;
    const parts: InlinePart[] = [];
    const counted = searches(() => parts.push(...line(source)));
    expect(parts.at(-1)).toEqual(mention("@Anna"));
    expect(parts.filter((part) => part.kind === "link")).toHaveLength(300);
    // Zwei Schreibweisen ("@Anna Weber", "@Anna"), je eine Suche mit Fund und eine ohne.
    expect(counted.mentions).toBeLessThan(10);
  });

  it("looks for a name once per mention of it, however often another name is mentioned", () => {
    // 20 weitere Namen, die in der Zeile nicht stehen: je eine Suche, ohne Fund.
    const others = Array.from({ length: 20 }, (_, index) => ({
      id: `person-${index}`,
      token: `@Person ${index}`,
    }));
    const blocks: FormatBlock[] = [];
    const counted = searches(() =>
      blocks.push(...formatChatText("@Anna ".repeat(300), [...anna, ...others])),
    );
    const [block] = blocks;
    const parts = block?.kind === "paragraph" ? block.lines[0]! : [];
    expect(parts.filter((part) => part.kind === "mention")).toHaveLength(300);
    // "@Anna" einmal je Erwähnung und einmal ohne Fund, jeder andere Name einmal.
    expect(counted.mentions).toBeLessThan(350);
  });
});

describe("an address of punctuation", () => {
  it("ends the link before the punctuation it closes with, wherever else it has some", () => {
    expect(line("https://a.test/x...y?!).")).toEqual([
      link("https://a.test/x...y", "https://a.test/x...y"),
      text("?!)."),
    ]);
  });

  // Geprüft wird ein Verhältnis, nicht die Dauer; die Grenze ist das Zwanzigfache.
  it("costs about the time of a line of text as long", () => {
    const lines = (one: string) => `${one}\n`.repeat(50);
    const [dots, plain] = [lines(`https://a.test/${".".repeat(3980)}x`), lines("a".repeat(3996))];
    const cost = cpuTime(() => plainChatText(dots)) / cpuTime(() => plainChatText(plain));
    expect(cost).toBeLessThan(20);
  });
});

describe("blocks", () => {
  it("makes lines with '- ' a list and keeps the rest as paragraphs", () => {
    expect(formatChatText("Liste:\n- eins\n- **zwei**\nEnde", anna)).toEqual([
      { kind: "paragraph", lines: [[text("Liste:")]] },
      { kind: "list", items: [[text("eins")], [text("zwei", true)]] },
      { kind: "paragraph", lines: [[text("Ende")]] },
    ]);
  });

  it("does not take a dash without a space for a list", () => {
    expect(formatChatText("-eins\n-", anna)).toEqual([
      { kind: "paragraph", lines: [[text("-eins")], [text("-")]] },
    ]);
  });

  it("keeps line breaks and empty lines", () => {
    expect(formatChatText("a\n\nb", anna)).toEqual([
      { kind: "paragraph", lines: [[text("a")], [], [text("b")]] },
    ]);
  });

  it("does not let a NUL in the text pose as a building block", () => {
    expect(line("a\u0000b")).toEqual([text("a�b")]);
  });
});

describe("plain text for previews", () => {
  it("drops the marks and shows a link with its label", () => {
    expect(
      plainChatText("**fett** und _kursiv_ [Plan](https://example.test/p)\n- eins\n- zwei"),
    ).toBe("fett und kursiv Plan\neins\nzwei");
  });

  it("keeps mentions, addresses and file names as they are", () => {
    expect(plainChatText("**Hallo @Anna**")).toBe("Hallo @Anna");
    expect(plainChatText("siehe https://example.test/a_b_c.")).toBe(
      "siehe https://example.test/a_b_c.",
    );
    expect(plainChatText("rechnung_2026_final.pdf, 2 * 3")).toBe("rechnung_2026_final.pdf, 2 * 3");
    expect(plainChatText("**offen")).toBe("**offen");
  });
});

describe("applying a format to the selection", () => {
  it("wraps the selection and keeps it on the words", () => {
    expect(wrapSelection("Hallo Welt", 6, 10, "**")).toEqual({
      text: "Hallo **Welt**",
      start: 8,
      end: 12,
    });
    expect(wrapSelection("Hallo Welt", 6, 10, "_")).toEqual({
      text: "Hallo _Welt_",
      start: 7,
      end: 11,
    });
  });

  it("takes the marks off again, around or inside the selection", () => {
    expect(wrapSelection("Hallo **Welt**", 8, 12, "**")).toEqual({
      text: "Hallo Welt",
      start: 6,
      end: 10,
    });
    expect(wrapSelection("Hallo **Welt**", 6, 14, "**")).toEqual({
      text: "Hallo Welt",
      start: 6,
      end: 10,
    });
  });

  it("keeps the marks off the spaces at the ends of the selection", () => {
    // A double click on Windows selects the word with the space after it.
    const next = wrapSelection("hallo welt", 0, 6, "**");
    expect(next).toEqual({ text: "**hallo** welt", start: 2, end: 7 });
    expect(line(next.text)).toEqual([text("hallo", true), text(" welt")]);
    expect(wrapSelection("a  b", 1, 3, "_")).toEqual({ text: "a  b", start: 1, end: 3 });
  });

  it("takes the marks off a selection that has spaces at its ends, too", () => {
    expect(wrapSelection("**hallo** welt", 0, 10, "**")).toEqual({
      text: "hallo welt",
      start: 0,
      end: 5,
    });
  });

  it("knows whether the selection already has the format", () => {
    expect(isWrapped("Hallo **Welt**", 8, 12, "**")).toBe(true);
    expect(isWrapped("Hallo **Welt**", 6, 14, "**")).toBe(true);
    expect(isWrapped("Hallo **Welt**", 8, 12, "_")).toBe(false);
    expect(isWrapped("Hallo Welt", 6, 10, "**")).toBe(false);
  });

  it("does nothing without a selection", () => {
    expect(wrapSelection("Hallo", 2, 2, "**")).toEqual({ text: "Hallo", start: 2, end: 2 });
    expect(listSelection("Hallo", 2, 2)).toEqual({ text: "Hallo", start: 2, end: 2 });
  });

  it("turns every selected line into a list item, whole lines even for a partial selection", () => {
    expect(listSelection("eins\nzwei", 0, 9)).toEqual({
      text: "- eins\n- zwei",
      start: 2,
      end: 13,
    });
    expect(listSelection("eins\nzwei drei", 2, 8)).toEqual({
      text: "- eins\n- zwei drei",
      start: 4,
      end: 12,
    });
    expect(listSelection("a\n\nb", 0, 4)).toEqual({ text: "- a\n\n- b", start: 2, end: 8 });
  });

  it("leaves the next line alone when the selection ends right after a line break", () => {
    expect(listSelection("eins\nzwei", 0, 5)).toEqual({ text: "- eins\nzwei", start: 2, end: 7 });
  });

  it("takes the list marks off when every selected line has one", () => {
    expect(listSelection("- eins\n- zwei", 2, 13)).toEqual({
      text: "eins\nzwei",
      start: 0,
      end: 9,
    });
    expect(listSelection("- eins\nzwei", 0, 11)).toEqual({
      text: "- eins\n- zwei",
      start: 0,
      end: 13,
    });
  });

  it("maps strong, emphasis and list onto the right change", () => {
    expect(formatSelection("Hallo Welt", 6, 10, "strong").text).toBe("Hallo **Welt**");
    expect(formatSelection("Hallo Welt", 6, 10, "emphasis").text).toBe("Hallo _Welt_");
    expect(formatSelection("Hallo Welt", 0, 10, "list").text).toBe("- Hallo Welt");
  });

  it("knows whether the selected lines are list items", () => {
    expect(isListed("- eins\n- zwei", 2, 13)).toBe(true);
    expect(isListed("- eins\n\n- zwei", 0, 14)).toBe(true);
    expect(isListed("- eins\nzwei", 0, 11)).toBe(false);
    expect(isListed("eins", 0, 4)).toBe(false);
    expect(isListed("- eins", 3, 3)).toBe(false);
  });

  it("makes a link of the selection and an address", () => {
    expect(linkSelection("Siehe Plan hier", 6, 10, "https://example.test/p")).toEqual({
      text: "Siehe [Plan](https://example.test/p) hier",
      start: 7,
      end: 11,
    });
  });

  it("keeps a ) in the address from ending the link early", () => {
    expect(linkSelection("Plan", 0, 4, "https://example.test/a_(b)").text).toBe(
      "[Plan](https://example.test/a_(b%29)",
    );
  });

  it("makes no link of a selection that a link cannot hold", () => {
    expect(linkSelection("a]b", 0, 3, "https://example.test/")).toEqual({
      text: "a]b",
      start: 0,
      end: 3,
    });
    expect(linkSelection("a\nb", 0, 3, "https://example.test/").text).toBe("a\nb");
    expect(linkSelection("Plan", 0, 4, "javascript:alert(1)").text).toBe("Plan");
  });
});
