/**
 * Ein Stück einer geöffneten Mail, das kopiert wurde und in eine Signatur soll. In der Zwischenablage
 * steht von Bildern nur die `blob:`-Adresse, und die gilt nicht mehr, sobald die Mail zu ist; im
 * dunklen Design stehen dort die Farben für den dunklen Grund. Darum merkt sich Kontext zur letzten
 * Kopie ihre Bilder und das Design, nur im Arbeitsspeicher.
 */
import { lightColors } from "./mail-colors";

const copied = new Map<string, Promise<File | null>>();
const last = { text: "", dark: false };

/** Zum Vergleichen: `toString` der Auswahl trennt Blöcke mit Zeilen und folgt `text-transform`. */
const letters = (text: string | null | undefined) => (text ?? "").replace(/\s+/g, "").toUpperCase();

/** Über eine Zeichenfläche: `fetch` auf `blob:` lässt die CSP nicht zu (`connect-src 'self'`). */
const asFile = async (img: HTMLImageElement): Promise<File | null> => {
  const canvas = document.createElement("canvas");
  canvas.width = img.naturalWidth;
  canvas.height = img.naturalHeight;
  // Sofort gezeichnet, solange die Adresse gilt; nur das Verpacken dauert.
  canvas.getContext("2d")?.drawImage(img, 0, 0);
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/png"));
  return blob && new File([blob], "", { type: "image/png" });
};

/** Für das `copy` im Dokument einer Mail. */
export const rememberCopied = (event: Event): void => {
  const mail = event.currentTarget as Document;
  const selection = mail.getSelection();
  copied.clear();
  // Nur was man sieht: Verstecktes und <style> kommen auch nicht in die Zwischenablage.
  last.text = letters(selection?.toString());
  last.dark =
    mail.defaultView?.getComputedStyle(mail.documentElement).colorScheme === "dark" && !!last.text;
  for (const img of mail.images) {
    if (img.src.startsWith("blob:") && img.naturalWidth && selection?.containsNode(img, true))
      copied.set(
        img.src,
        asFile(img).catch(() => null),
      );
  }
};

const load = async (src: string): Promise<File | null> => {
  const img = new Image();
  img.src = src;
  await img.decode();
  return asFile(img);
};

/** Das Bild zu einer kopierten `blob:`-Adresse, auch aus einem anderen Tab, in dem die Mail noch offen ist. */
export const copiedPicture = (src: string): Promise<File | null> =>
  src.startsWith("blob:")
    ? (copied.get(src) ?? load(src).catch(() => null))
    : Promise.resolve(null);

/** Eingefügtes HTML mit Farben für weißes Papier, falls es aus einer dunkel gezeigten Mail kommt. */
export const forWhitePaper = (html: string): string => {
  if (!last.dark) return html;
  const doc = new DOMParser().parseFromString(html, "text/html");
  if (letters(doc.body.textContent) !== last.text) return html;
  lightColors(doc.body);
  return doc.body.innerHTML;
};
