/**
 * Welche Bilder als Logo gelten: PNG und ICO, an den ersten Bytes erkannt, nicht an dem, was der
 * fremde Server behauptet. Kein SVG: Es kann Skripte und Verweise tragen. Die Maße stehen im Kopf der
 * Datei und sind begrenzt, denn wenige KB können ein Bild sein, das entpackt den Speicher füllt.
 */

/** Ein Icon von 180 px hat wenige KB; der Rest ist Luft. */
export const MAX_LOGO_BYTES = 100_000;
const MAX_SIDE = 512;

export type LogoType = "image/png" | "image/x-icon";
export type Logo = { type: LogoType; image: Uint8Array };

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const MAX_ICONS = 32;

const viewOf = (bytes: Uint8Array) =>
  new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

const fits = (width: number, height: number): boolean =>
  width > 0 && height > 0 && width <= MAX_SIDE && height <= MAX_SIDE;

const isPng = (bytes: Uint8Array): boolean =>
  PNG_SIGNATURE.every((byte, index) => bytes[index] === byte);

/** Länge 13 und „IHDR“: So beginnt jedes PNG nach der Signatur (PNG §5.6, §11.2.1). */
const IHDR = [0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52];

/**
 * Breite und Höhe stehen im ersten Chunk, IHDR. Ein anderer davor (Apples „CgBI“) täuschte hier
 * kleine Maße vor.
 */
const pngFits = (bytes: Uint8Array): boolean =>
  bytes.length >= 33 &&
  IHDR.every((byte, index) => bytes[8 + index] === byte) &&
  fits(viewOf(bytes).getUint32(16), viewOf(bytes).getUint32(20));

/** Ein Bild in einem ICO: ein PNG oder ein BMP ohne Dateikopf, dessen Höhe die Maske mitzählt. */
const iconFits = (bytes: Uint8Array): boolean => {
  if (isPng(bytes)) return pngFits(bytes);
  if (bytes.length < 40) return false;
  const view = viewOf(bytes);
  return fits(view.getInt32(4, true), view.getInt32(8, true) / 2);
};

/**
 * ICO: ein Kopf aus 6 Bytes (0, 1, Anzahl), dann je Bild 16 Bytes mit Länge und Stelle am Ende
 * (ICONDIR und ICONDIRENTRY, https://learn.microsoft.com/previous-versions/ms997538(v=msdn.10)).
 */
const isIco = (bytes: Uint8Array): boolean => {
  if (bytes.length < 22) return false;
  const view = viewOf(bytes);
  const count = view.getUint16(4, true);
  if (view.getUint32(0, true) !== 0x00010000 || count < 1 || count > MAX_ICONS) return false;
  if (bytes.length < 6 + 16 * count) return false;
  return Array.from({ length: count }, (_, index) => {
    const entry = 6 + 16 * index;
    const [size, offset] = [view.getUint32(entry + 8, true), view.getUint32(entry + 12, true)];
    return bytes.subarray(offset, offset + size);
  }).every(iconFits);
};

/** Das Bild als Logo, oder null. */
export const logoOf = (image: Uint8Array): Logo | null => {
  if (image.length > MAX_LOGO_BYTES) return null;
  if (isPng(image)) return pngFits(image) ? { type: "image/png", image } : null;
  return isIco(image) ? { type: "image/x-icon", image } : null;
};
