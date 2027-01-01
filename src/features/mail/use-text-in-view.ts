/**
 * Mail schreiben am Handy mit offener Tastatur (#849): Adressen, Betreff und Text scrollen dort
 * gemeinsam im Rahmen. Wird es neben den Adressen zu eng für den Text und steht die Schreibmarke
 * darin, rückt er an den Anfang des Rahmens; Hochscrollen holt die Adressen zurück.
 *
 * Gemessen wird der Rahmen, nicht die Tastatur: iPhone und Android machen ihr auf verschiedene Weise
 * Platz (use-visible-height.ts), und sie kann schon offen sein, bevor es den Rahmen gibt. Ab `md`
 * scrollt der Rahmen nicht (`overflow-hidden`): Dort bekäme man die Adressen nicht zurück.
 */
import type { Editor } from "@tiptap/core";
import { type RefObject, useEffect } from "react";

/**
 * Formatierung (49 px) und Mindesthöhe des Texts (120 px, composer.tsx). Mehr, und es gälte auf
 * kleinen Handys schon ohne Tastatur als eng: Eine Antwort an alle öffnete ohne ihre Empfänger.
 */
const ROOM_PX = 170;

/** In rem wie `md` von Tailwind. */
const isPhone = () => window.matchMedia?.("(width < 48rem)").matches;

/**
 * Für `scrollThreshold` und `scrollMargin` des Editors: ProseMirror scrollt selbst und kennt
 * `scroll-padding` nicht; ohne das stünde die Schreibmarke am Handy hinter der stehenden
 * Formatierungsleiste (56 px wie `scroll-pt-14` am Rahmen). Sonst gilt, was ProseMirror vorgibt.
 */
const underToolbar = (usual: number) => ({
  get top() {
    return isPhone() ? 56 : usual;
  },
  right: usual,
  bottom: usual,
  left: usual,
});
export const caretThreshold = underToolbar(0);
export const caretMargin = underToolbar(5);

export const useTextInView = (
  frame: RefObject<HTMLElement | null>,
  /** Was vor dem Text steht und wegscrollen darf. */
  above: RefObject<HTMLElement | null>,
  editor: Editor | null,
) =>
  useEffect(() => {
    const element = frame.current;
    if (!element || !editor) return;
    const addresses = () => above.current?.offsetHeight ?? 0;
    const isTight = () =>
      getComputedStyle(element).overflowY !== "hidden" &&
      element.clientHeight < addresses() + ROOM_PX;
    const showText = () => {
      if (!isTight() || !editor.isFocused) return;
      element.scrollTop = Math.max(element.scrollTop, addresses());
      editor.commands.scrollIntoView();
    };
    const last = { tight: false };
    const observer = new ResizeObserver(() => {
      const tight = isTight();
      // Nur wenn es eng wird: Wer danach zu den Adressen hochscrollt, bleibt dort.
      if (tight && !last.tight) showText();
      last.tight = tight;
    });
    observer.observe(element);
    editor.on("focus", showText);
    return () => {
      observer.disconnect();
      editor.off("focus", showText);
    };
  }, [frame, above, editor]);
