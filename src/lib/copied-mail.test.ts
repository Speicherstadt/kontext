import { afterEach, describe, expect, it, vi } from "vitest";
import { forWhitePaper, rememberCopied } from "./copied-mail";

afterEach(() => document.body.replaceChildren());

/** Kopiert alles aus einer dunkel gezeigten Mail; `shown` ist, was der Browser davon zeigt. */
const copyDark = (html: string, shown: string) => {
  const frame = document.createElement("iframe");
  document.body.append(frame);
  const mail = frame.contentDocument!;
  mail.body.innerHTML = html;
  const selection = mail.getSelection()!;
  selection.selectAllChildren(mail.body);
  // jsdom kennt weder color-scheme noch Unsichtbares in der Auswahl; so antwortet Chromium.
  vi.spyOn(selection, "toString").mockReturnValue(shown);
  vi.spyOn(mail.defaultView!, "getComputedStyle").mockReturnValue({
    colorScheme: "dark",
  } as CSSStyleDeclaration);
  mail.addEventListener("copy", rememberCopied);
  mail.dispatchEvent(new Event("copy"));
};

const LIGHT_TEXT = '<p style="color: rgb(250, 250, 250);">Anna</p><p>Haustechnik</p>';
const DARK_TEXT = '<p style="color: rgb(5, 5, 5);">Anna</p><p>Haustechnik</p>';

describe("forWhitePaper", () => {
  it("rechnet Farben einer dunkel gezeigten Mail zurück", () => {
    copyDark("<p>Anna</p><p>Haustechnik</p>", "Anna\n\nHaustechnik");
    expect(forWhitePaper(LIGHT_TEXT)).toBe(DARK_TEXT);
    expect(forWhitePaper("<p>Weber</p>")).toBe("<p>Weber</p>");
  });

  it.each([
    ["ein <style>", "<style>.a{color:red}</style>"],
    ["ein verstecktes Element", '<div style="display:none">Vorschautext</div>'],
  ])("auch wenn dazwischen %s steht, das nicht mitkopiert wird", (_what, hidden) => {
    copyDark(`<p>Anna</p>${hidden}<p>Haustechnik</p>`, "Anna\n\nHaustechnik");
    expect(forWhitePaper(LIGHT_TEXT)).toBe(DARK_TEXT);
  });

  it("auch wenn die Mail den Text in Großbuchstaben zeigt", () => {
    copyDark(
      '<p style="text-transform:uppercase">Anna</p><p>Haustechnik</p>',
      "ANNA\n\nHaustechnik",
    );
    expect(forWhitePaper(LIGHT_TEXT)).toBe(DARK_TEXT);
  });
});
