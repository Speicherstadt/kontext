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

/** So viel sollen Formatierung (49 px) und Text neben den Adressen mindestens haben. */
const ROOM_PX = 250;

/** Abstand, den ProseMirror von sich aus hält, und der unter der stehenden Formatierungsleiste. */
const MARGIN_PX = 5;
const UNDER_TOOLBAR_PX = 56;

/**
 * Für `scrollThreshold` und `scrollMargin` des Editors: ProseMirror scrollt selbst und kennt
 * `scroll-padding` nicht; ohne das stünde die Schreibmarke am Handy hinter der Leiste.
 */
export const caretMargin = {
  get top() {
    return window.matchMedia?.("(max-width: 767.98px)").matches ? UNDER_TOOLBAR_PX : MARGIN_PX;
  },
  right: MARGIN_PX,
  bottom: MARGIN_PX,
  left: MARGIN_PX,
};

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
