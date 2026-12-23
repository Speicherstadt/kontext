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
