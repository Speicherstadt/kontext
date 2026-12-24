/** Ein Bild für die Signatur: auf Anzeigegröße verkleinert, als `data:` (lib/signature-picture.ts). */
import { base64ToBytes, bytesToBase64 } from "@/lib/bytes";
import { displayWidth, drawnWidths, PICTURE_MAX_BYTES, staysAsIs } from "@/lib/signature-picture";
import { m } from "@/paraglide/messages";

export type ShrunkPicture = { uri: string; width: number };

/** Der Alternativtext eines neuen Bildes: sein Dateiname ohne Endung. */
export const altOf = (file: File): string => file.name.replace(/\.[^.]+$/, "");

const dataUri = async (blob: Blob) =>
  `data:${blob.type};base64,${bytesToBase64(new Uint8Array(await blob.arrayBuffer()))}`;

const draw = async (bitmap: ImageBitmap, width: number, type: string): Promise<Blob> => {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = Math.max(1, Math.round((bitmap.height * width) / bitmap.width));
  const context = canvas.getContext("2d");
  if (context) context.imageSmoothingQuality = "high";
  context?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, type, 0.85));
  if (!blob) throw new Error(m.photo_not_image());
  return blob;
};

type Attempt = { width: number; type: string };

/** Das erste, das klein genug ist, sonst das kleinste. */
const firstFitting = async (
  bitmap: ImageBitmap,
  [attempt, ...smaller]: Attempt[],
): Promise<Blob> => {
  const blob = await draw(bitmap, attempt!.width, attempt!.type);
  return blob.size <= PICTURE_MAX_BYTES || !smaller.length ? blob : firstFitting(bitmap, smaller);
};

/** Ob nichts durchscheint; dann zeigt JPEG dasselbe. Klein gezeichnet reicht dafür. */
const isOpaque = (bitmap: ImageBitmap): boolean => {
  const canvas = Object.assign(document.createElement("canvas"), { width: 64, height: 64 });
  const context = canvas.getContext("2d");
  if (!context) return false;
  context.drawImage(bitmap, 0, 0, 64, 64);
  const { data } = context.getImageData(0, 0, 64, 64);
  return data.every((value, index) => index % 4 !== 3 || value === 255);
};

/** PNG zuerst, für scharfe Kanten; ein Foto passt so nicht und wird, wenn es geht, zu JPEG. */
const attempts = (bitmap: ImageBitmap, type: string, widths: number[]): Attempt[] => {
  const as = (format: string) => widths.map((width) => ({ width, type: format }));
  if (type === "image/jpeg") return as(type);
  return isOpaque(bitmap) ? [...as("image/png"), ...as("image/jpeg")] : as("image/png");
};

/** `wanted`: die Breite, in der die Signatur das Bild zeigt, falls sie eine nennt. */
export const shrinkPicture = async (file: Blob, wanted?: number | null): Promise<ShrunkPicture> => {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" }).catch(() => {
    throw new Error(m.photo_not_image());
  });
  try {
    const width = displayWidth(bitmap.width, wanted);
    if (staysAsIs({ type: file.type, size: file.size, width: bitmap.width }, width))
      return { uri: await dataUri(file), width };
    const widths = drawnWidths(bitmap.width, width);
    const blob = await firstFitting(bitmap, attempts(bitmap, file.type, widths));
    return { uri: await dataUri(blob), width };
  } finally {
    bitmap.close();
  }
};

/** Ein `data:`-Bild aus eingefügtem HTML, genauso verkleinert. */
export const shrinkDataUri = async (uri: string, wanted: number | null): Promise<ShrunkPicture> => {
  const [head = "", data = ""] = uri.split(",");
  const type = head.slice("data:".length).split(";")[0]!.toLowerCase();
  const blob = new Blob([base64ToBytes(data.replace(/\s+/g, ""))], { type });
  return shrinkPicture(blob, wanted);
};
