import { afterEach, describe, expect, it, vi } from "vitest";
import { copiedPicture, forWhitePaper, rememberCopied } from "./copied-mail";

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

/** Eine geöffnete Mail mit diesen Bildern, ganz markiert und kopiert; `side`: Kantenlänge je Bild. */
const copyMail = (sources: string[], side: number) => {
  const mail = document.implementation.createHTMLDocument();
  mail.body.innerHTML = `<p>Weber</p>${sources.map((src) => `<img src="${src}">`).join("")}`;
  for (const img of mail.images) {
    Object.defineProperty(img, "naturalWidth", { value: side });
    Object.defineProperty(img, "naturalHeight", { value: side });
  }
  const range = mail.createRange();
  range.selectNodeContents(mail.body);
  const selection = { rangeCount: 1, getRangeAt: () => range, containsNode: () => true };
  vi.spyOn(mail, "getSelection").mockReturnValue(selection as unknown as Selection);
  mail.addEventListener("copy", rememberCopied);
  mail.dispatchEvent(new Event("copy"));
};

/** Die Pixel aller Zeichenflächen; jedes kostet vier Bytes, bis das Bild verpackt ist. */
const drawnPixels = () => {
  const drawn: number[] = [];
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(function (
    this: HTMLCanvasElement,
  ) {
    drawn.push(this.width * this.height);
    return { drawImage: () => undefined } as unknown as null;
  });
  vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((done) =>
    done(new Blob(["x"], { type: "image/png" })),
  );
  return () => drawn.reduce((sum, pixels) => sum + pixels, 0);
};

const MEGAPIXEL = 1_000_000;

describe("eine fremde Mail kopieren", () => {
  it("füllt den Speicher nicht, wenn die Mail ein Bild tausendmal zeigt", async () => {
    const pixels = drawnPixels();
    copyMail(Array(1000).fill("blob:https://kontext.test/a"), 2000);
    expect(pixels()).toBeLessThanOrEqual(4 * MEGAPIXEL);
    expect(await copiedPicture("blob:https://kontext.test/a")).toBeInstanceOf(File);
  });

  it("füllt den Speicher nicht mit vielen riesigen Bildern", async () => {
    const pixels = drawnPixels();
    copyMail(
      Array.from({ length: 100 }, (_, index) => `blob:https://kontext.test/${index}`),
      8000,
    );
    expect(pixels()).toBeLessThanOrEqual(64 * MEGAPIXEL);
    expect(await copiedPicture("blob:https://kontext.test/0")).toBeInstanceOf(File);
  });
});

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
