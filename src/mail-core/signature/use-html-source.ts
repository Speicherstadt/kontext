/** Der HTML-Quelltext einer Signatur und seine Bilder, im Quelltext nur mit kurzem Namen. */
import { useState } from "react";
import { escapeHtml } from "@/lib/html";
import {
  foldPictures,
  type SignaturePicture,
  type SignatureSource,
  signaturePictures,
} from "@/lib/signature-html";
import { altOf, shrinkDataUri, shrinkPicture } from "@/mail-core/signature/shrink";
import { m } from "@/paraglide/messages";

/** Eine Auswahl im Quelltext. */
export type SourceRange = { start: number; end: number };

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

  const upload = async ({ src, width }: SignaturePicture, file: File) => {
    try {
      setPicture(src, (await shrinkPicture(file, width)).uri);
    } catch (error) {
      onError(m.common_error({ message: (error as Error).message }));
    }
  };

  /** Neue Bilder an die Stelle im Quelltext, an der man steht; ohne Stelle ans Ende. */
  const insert = async (files: File[], at: SourceRange | null) => {
    try {
      const tags = await Promise.all(
        files.map(async (file) => {
          const { uri, width } = await shrinkPicture(file);
          return `<img src="${uri}" alt="${escapeHtml(altOf(file))}" width="${width}">`;
        }),
      );
      setSource(({ html, pictures }) => {
        const { start: from, end } = at ?? { start: html.length, end: html.length };
        return foldPictures({
          html: `${html.slice(0, from)}${tags.join("")}${html.slice(end)}`,
          pictures,
        });
      });
    } catch (error) {
      onError(m.common_error({ message: (error as Error).message }));
    }
  };
  return { source, change, upload, insert };
};
