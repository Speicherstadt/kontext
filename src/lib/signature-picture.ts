/**
 * Wie groß ein Bild der Signatur sein darf und in welcher Breite es gezeichnet wird. Es steckt in
 * der Signatur jeder Absenderadresse, und Stalwart nimmt je Signatur höchstens `maxSignatureSize`
 * Bytes (SIGNATURE_MAX_BYTES in server/company/signature.ts). Rein; gezeichnet wird in
 * mail-core/signature/shrink.ts.
 */

/** Bis hier bleibt ein Bild, wie es ist; ein verkleinertes soll darunter kommen. */
export const PICTURE_MAX_BYTES = 40_000;

/** So breit erscheint ein neu eingefügtes Bild höchstens. */
const DEFAULT_WIDTH = 240;

export const displayWidth = (natural: number, wanted?: number | null): number =>
  wanted || Math.min(natural, DEFAULT_WIDTH);

/** Pixel je Einheit (CSS Values 4, 6.2); eine bloße Zahl ist wie im Attribut `width` in Pixeln. */
const UNITS: Record<string, number> = {
  "": 1,
  px: 1,
  in: 96,
  cm: 96 / 2.54,
  mm: 9.6 / 2.54,
  pt: 4 / 3,
  pc: 16,
  // Prozent von einer Mail in üblicher Breite.
  "%": 6,
};

const pixels = (length: string | null): number | null => {
  const [, value, unit = ""] =
    /^\s*(\d*\.?\d+)\s*(px|in|cm|mm|pt|pc|%)?\s*$/i.exec(length ?? "") ?? [];
  return value ? Math.round(Number(value) * UNITS[unit.toLowerCase()]!) || null : null;
};

/** Die Breite in Pixeln, in der das HTML ein Bild zeigt, falls es eine nennt; `style` gilt zuerst. */
export const shownWidth = (img: HTMLImageElement): number | null => {
  const width = pixels(img.style.width) ?? pixels(img.getAttribute("width"));
  const most = pixels(img.style.maxWidth);
  return width && most ? Math.min(width, most) : width;
};

/** Die Breiten, in denen es gezeichnet wird, bis eine klein genug ist: scharf auf 2×-Bildschirmen zuerst. */
export const drawnWidths = (natural: number, shown: number): number[] => [
  ...new Set([2, 1.5, 1].map((scale) => Math.min(natural, Math.round(shown * scale)))),
];

/**
 * Ob das Bild so bleibt: klein genug, nicht breiter als nötig und kein WebP, das Outlook unter
 * Windows nicht zeigt. So behält auch ein kleines GIF seine Bewegung.
 */
export const staysAsIs = (
  picture: { type: string; size: number; width: number },
  shown: number,
): boolean =>
  picture.type !== "image/webp" &&
  picture.size <= PICTURE_MAX_BYTES &&
  (picture.width <= shown * 2 || picture.type === "image/gif");
