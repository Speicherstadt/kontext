import { afterEach, describe, expect, it, vi } from "vitest";
import { copiedPicture, rememberCopied } from "./copied-mail";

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

afterEach(() => vi.restoreAllMocks());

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
