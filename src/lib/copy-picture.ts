/**
 * Ein Bild in die Zwischenablage legen, zum Einfügen in jede andere App. Als PNG, weil Browser
 * nur das sicher schreiben (Clipboard API, „mandatory data types“).
 */

/**
 * Über ein <img> statt fetch: Die CSP erlaubt `blob:` nur Bildern (server/headers.ts), und so liegen
 * die Bilder vertraulicher Kanäle vor.
 */
const pngOf = async (url: string): Promise<Blob> => {
  const picture = new Image();
  picture.src = url;
  await picture.decode();
  const canvas = document.createElement("canvas");
  canvas.width = picture.naturalWidth;
  canvas.height = picture.naturalHeight;
  canvas.getContext("2d")?.drawImage(picture, 0, 0);
  const png = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/png"));
  if (!png) throw new Error("PNG");
  return png;
};

/**
 * Noch im Klick aufrufen: Safari lässt nur dann schreiben. Darum bekommt die Zwischenablage das
 * Versprechen auf das Bild, nicht erst das fertige.
 */
export const copyPicture = async (url: string): Promise<void> =>
  navigator.clipboard.write([new ClipboardItem({ "image/png": pngOf(url) })]);
