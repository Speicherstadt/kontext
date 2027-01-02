/**
 * Fits the iframe of a mail to its content: as high as the mail, and a mail laid out wider than
 * the frame (a newsletter of 600 px on a phone) scaled down to its width, as Gmail and Apple Mail
 * do. Without that the frame would cut it off on the right.
 */
import { type CSSProperties, type RefObject, useEffect, useRef, useState } from "react";

/** Room below the content, so the last line's descenders are not cut. */
const SPARE = 8;

/** How far a content `contentWidth` wide has to shrink to fit `frameWidth`; 1 when it fits. */
export const fitScale = (contentWidth: number, frameWidth: number): number =>
  frameWidth > 0 && contentWidth > frameWidth ? frameWidth / contentWidth : 1;

/**
 * Scales the document's body to the frame's width and returns the height it then takes. Measured
 * unscaled each time, so a frame grown wider (a phone turned) scales less again. `zoom` shrinks
 * the layout, not only the picture, so the document's height follows; the scaled height is read
 * from the box, as `scrollHeight` stays in the body's own, unzoomed pixels.
 */
const fitBody = (document: Document): number => {
  const { body, documentElement } = document;
  body.style.zoom = "";
  const scale = fitScale(documentElement.scrollWidth, documentElement.clientWidth);
  if (scale === 1) return body.scrollHeight + SPARE;
  body.style.zoom = String(scale);
  return Math.ceil(body.getBoundingClientRect().height) + SPARE;
};

/** Ob der Frame schon die Mail zeigt und nicht mehr das leere `about:blank` davor. */
const showsMail = (document: Document | null): boolean =>
  Boolean(document?.URL.startsWith("about:srcdoc") && document.readyState !== "loading");

/**
 * Der Frame und sein Stil. Gemessen, sobald die Mail im Frame steht, nach dem Laden und immer, wenn
 * der Inhalt seine Größe ändert: Bilder kommen an, der Frame wird breiter oder schmaler.
 *
 * Bis zur ersten Messung ist er unsichtbar: Das leere Dokument davor ist hell, und auf einer dunklen
 * Seite malt Safari es deckend weiß (CSS Color Adjustment, „color-scheme“ im Frame anders als in der
 * Seite). Als weißer Kasten blitzte es bei jeder Mail auf.
 */
export const useFittedFrame = (
  initialHeight: number,
): [RefObject<HTMLIFrameElement | null>, CSSProperties] => {
  const frame = useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = useState<number | null>(null);

  useEffect(() => {
    const element = frame.current;
    if (!element) return;
    // let: lebt über die load-Ereignisse hinweg; jedes Laden ersetzt den Beobachter des alten
    // Dokuments, das Aufräumen trennt den letzten.
    let observer: ResizeObserver | undefined;
    const measure = () => {
      const document = element.contentDocument;
      if (!document?.body) return;
      setHeight(fitBody(document));
      observer?.disconnect();
      // Measured in the next frame, so setting the height does not loop within one frame.
      observer = new ResizeObserver(() =>
        requestAnimationFrame(() => setHeight(fitBody(document))),
      );
      observer.observe(document.body);
    };
    // Nicht erst bei `load`: Das wartet auf jedes Bild der Mail.
    const controller = new AbortController();
    const measureOnceShown = () => {
      if (controller.signal.aborted) return;
      if (showsMail(element.contentDocument)) measure();
      else requestAnimationFrame(measureOnceShown);
    };
    measureOnceShown();
    element.addEventListener("load", measure, { signal: controller.signal });
    return () => {
      controller.abort();
      observer?.disconnect();
    };
  }, []);

  return [frame, height === null ? { height: initialHeight, visibility: "hidden" } : { height }];
};
