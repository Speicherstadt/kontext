/**
 * Mail schreiben am Handy mit offener Tastatur (#849): Adressen, Betreff und Text scrollen dort
 * gemeinsam im Rahmen. Nimmt die Tastatur ihm Höhe und steht die Schreibmarke im Text, rückt dieser
 * an den Anfang des Rahmens; Hochscrollen holt die Adressen zurück.
 *
 * Gemessen wird der Rahmen, nicht die Tastatur: iPhone und Android machen ihr auf verschiedene Weise
 * Platz (use-visible-height.ts). Am Desktop scrollt der Rahmen nicht, dort bleibt alles stehen.
 */
import type { Editor } from "@tiptap/core";
import { type RefObject, useEffect } from "react";

/** So viel Höhe nimmt nur eine Tastatur, keine zweite Zeile Empfänger. */
const KEYBOARD_PX = 120;

export const useTextInView = (
  frame: RefObject<HTMLElement | null>,
  /** Was vor dem Text steht und wegscrollen darf. */
  above: RefObject<HTMLElement | null>,
  editor: Editor | null,
) =>
  useEffect(() => {
    const element = frame.current;
    if (!element || !editor) return;
    const size = { width: 0, full: 0, height: 0 };
    const isShort = () => size.full - size.height > KEYBOARD_PX;
    const showText = () => {
      if (!isShort() || !editor.isFocused) return;
      element.scrollTop = Math.max(element.scrollTop, above.current?.offsetHeight ?? 0);
      editor.commands.scrollIntoView();
    };
    const observer = new ResizeObserver(() => {
      const { clientWidth: width, clientHeight: height } = element;
      const shrinks = height < size.height;
      // Gedreht gilt eine neue volle Höhe.
      size.full = width === size.width ? Math.max(size.full, height) : height;
      size.width = width;
      size.height = height;
      if (shrinks) showText();
    });
    observer.observe(element);
    editor.on("focus", showText);
    return () => {
      observer.disconnect();
      editor.off("focus", showText);
    };
  }, [frame, above, editor]);
