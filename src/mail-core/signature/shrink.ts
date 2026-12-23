/** Ein Bild für die Signatur: auf Anzeigegröße verkleinert, als `data:` (lib/signature-picture.ts). */
import { base64ToBytes, bytesToBase64 } from "@/lib/bytes";
import { displayWidth, drawnWidths, PICTURE_MAX_BYTES, staysAsIs } from "@/lib/signature-picture";
import { m } from "@/paraglide/messages";

export type ShrunkPicture = { uri: string; width: number };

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

/** Das erste, das klein genug ist, sonst das kleinste. */
const firstFitting = async (
  bitmap: ImageBitmap,
  [width, ...smaller]: number[],
  type: string,
): Promise<Blob> => {
  const blob = await draw(bitmap, width!, type);
  return blob.size <= PICTURE_MAX_BYTES || !smaller.length
    ? blob
    : firstFitting(bitmap, smaller, type);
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
    const type = file.type === "image/jpeg" ? "image/jpeg" : "image/png";
    const blob = await firstFitting(bitmap, drawnWidths(bitmap.width, width), type);
    return { uri: await dataUri(blob), width };
  } finally {
    bitmap.close();
  }
};

/** Ein `data:`-Bild aus eingefügtem HTML, genauso verkleinert. */
export const shrinkDataUri = async (uri: string, wanted: number | null): Promise<string> => {
  const [head = "", data = ""] = uri.split(",");
  const type = head.slice("data:".length).split(";")[0]!.toLowerCase();
  const blob = new Blob([base64ToBytes(data.replace(/\s+/g, ""))], { type });
  return (await shrinkPicture(blob, wanted)).uri;
};
