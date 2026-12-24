/** Der HTML-Quelltext einer Signatur und seine Bilder, im Quelltext nur mit kurzem Namen. */
import { useState } from "react";
import { copiedPicture } from "@/lib/copied-mail";
import { escapeHtml } from "@/lib/html";
import {
  fillNameless,
  foldPictures,
  type SignaturePicture,
  type SignatureSource,
  signaturePictures,
} from "@/lib/signature-html";
import { altOf, shrinkDataUri, shrinkPicture } from "@/mail-core/signature/shrink";
import { m } from "@/paraglide/messages";

/** Eine Auswahl im Quelltext, und in welchem: Danach kann er sich geändert haben. */
export type SourceRange = { start: number; end: number; html: string };

/**
 * Dieselbe Stelle im geänderten Quelltext: hinter dem, was dort eingefügt wurde. Hat sich nur
 * dahinter etwas geändert, bleibt sie; sonst gibt es sie nicht mehr (null).
 */
export const rangeIn = (html: string, range: SourceRange | null): SourceRange | null => {
  if (!range || range.html === html) return range;
  const after = range.html.slice(range.end);
  if (html.endsWith(after)) {
    const at = html.length - after.length;
    return { start: at, end: at, html };
  }
  return html.startsWith(range.html.slice(0, range.end)) ? { ...range, html } : null;
};

/** Neues HTML an eine Stelle im Quelltext; ohne Stelle ans Ende. */
const placed = ({ html, pictures }: SignatureSource, added: string, at: SourceRange | null) => {
  const { start, end } = rangeIn(html, at) ?? { start: html.length, end: html.length };
  return foldPictures({ html: `${html.slice(0, start)}${added}${html.slice(end)}`, pictures });
};

/** Die Bilder in eingefügtem HTML, verkleinert als `data:`, auch die aus einer Mail in Kontext. */
const withPictures = async (pasted: string): Promise<string> => {
  const { html, pictures } = foldPictures({ html: pasted, pictures: {} });
  const small = await Promise.all(
    signaturePictures({ html, pictures }).map(async ({ src, width }) => {
      const uri = pictures[src];
      // Lässt es sich nicht lesen, bleibt es, wie es kam.
      const shrunk = await (async () => {
        if (uri) return shrinkDataUri(uri, width);
        const file = await copiedPicture(src);
        return file && shrinkPicture(file, width);
      })().catch(() => null);
      return { src, uri: shrunk?.uri ?? uri };
    }),
  );
  return small.reduce(
    (text, { src, uri }) => (uri ? text.replaceAll(`src="${src}"`, () => `src="${uri}"`) : text),
    html,
  );
};

export const useHtmlSource = (start: string, onError: (message: string) => void) => {
  const [source, setSource] = useState<SignatureSource>(() =>
    foldPictures({ html: start, pictures: {} }),
  );
  const setPicture = (src: string, uri: string) =>
    setSource((current) => ({ ...current, pictures: { ...current.pictures, [src]: uri } }));

  /** Neuer Quelltext: Bilder darin bekommen ihren Namen und werden verkleinert. */
  const change = (html: string) => {
    const next = foldPictures({ html, pictures: source.pictures });
    setSource(next);
    const added = signaturePictures(next).filter(
      ({ src, state }) => state === "embedded" && !Object.hasOwn(source.pictures, src),
    );
    for (const { src, width } of added) {
      // Lässt es sich nicht lesen, bleibt es, wie es kam.
      void shrinkDataUri(next.pictures[src]!, width).then(
        ({ uri }) => setPicture(src, uri),
        () => undefined,
      );
    }
  };

  const upload = async ({ src, width, nameless }: SignaturePicture, file: File) => {
    try {
      const { uri } = await shrinkPicture(file, width);
      if (nameless === undefined) setPicture(src, uri);
      else setSource((current) => fillNameless(current, nameless, uri));
    } catch (error) {
      onError(m.common_error({ message: (error as Error).message }));
    }
  };

  /** Neue Bilder an die Stelle im Quelltext, an der man steht. */
  const insert = async (files: File[], at: SourceRange | null) => {
    try {
      // Der Dateidialog lässt auch anderes zu, etwa SVG („Alle Dateien“).
      if (!files.length) throw new Error(m.photo_not_image());
      const tags = await Promise.all(
        files.map(async (file) => {
          const { uri, width } = await shrinkPicture(file);
          return `<img src="${uri}" alt="${escapeHtml(altOf(file))}" width="${width}">`;
        }),
      );
      setSource((current) => placed(current, tags.join(""), at));
    } catch (error) {
      onError(m.common_error({ message: (error as Error).message }));
    }
  };

  /** Eine sichtbare Signatur aus der Zwischenablage, als HTML mit ihren Bildern. */
  const paste = async (html: string, at: SourceRange | null) => {
    const added = await withPictures(html);
    setSource((current) => placed(current, added, at));
  };
  return { source, change, upload, insert, paste };
};
