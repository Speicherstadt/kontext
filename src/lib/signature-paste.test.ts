import { describe, expect, it } from "vitest";
import { pastedSource } from "./signature-paste";

describe("pastedSource", () => {
  it("nimmt von einer sichtbaren Signatur das HTML, ohne die Hülle der Zwischenablage", () => {
    const table = '<table><tbody><tr><td><img src="x"></td><td>Anna</td></tr></tbody></table>';
    const copied = `<html>\r\n<body>\r\n<!--StartFragment--><meta charset="utf-8">${table}<!--EndFragment-->\r\n</body>\r\n</html>`;
    expect(pastedSource(copied, "Anna")).toBe(table);
    expect(pastedSource("<p>Anna</p><p>Weber</p>", "Anna\nWeber")).toBe("<p>Anna</p><p>Weber</p>");
  });

  it("behält die Stile aus Word, die an Klassen hängen", () => {
    const word =
      "<html><head><style>.a{color:red}</style></head><body><p class=a>A</p></body></html>";
    expect(pastedSource(word, "A\nB")).toBe(word);
  });

  it.each([
    [
      "Quelltext aus einem Editor",
      '<pre>&lt;p style="color:red"&gt;</pre>',
      '<p style="color:red">\nAnna</p>',
    ],
    ["ein einzelnes Wort", "<span style='color:red'>Weber</span>", "Weber"],
    ["bloßer Text", "", "Anna\nWeber"],
  ])("lässt %s als Text", (_what, html, text) => {
    expect(pastedSource(html, text)).toBeNull();
  });

  it("hält eine Adresse in spitzen Klammern nicht für Quelltext", () => {
    expect(pastedSource("<p>Anna</p><p>x</p>", "Anna <info@weber.test>\nx")).not.toBeNull();
  });
});
