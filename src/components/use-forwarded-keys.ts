/**
 * Steht der Fokus in einer gelesenen Mail, kommen die Tasten der App nicht bis zu ihr: Der Frame hat
 * ein eigenes Dokument. Sie bekommt eine Kopie, auch der Browser lässt die Taste dann der App.
 *
 * Eine Mail kann damit nichts auslösen: In ihrem Frame läuft kein Skript, und weiter geht nur, was ein
 * Mensch drückt (`isTrusted`). Eingabefelder hat sie keine (`FORBIDDEN_TAGS` in lib/html.ts), getippt
 * wird darin also nie.
 */
import { type RefObject, useEffect } from "react";
import { isAppKey } from "@/lib/shortcuts";

/** Jedes `srcDoc` bringt ein neues Dokument, darum bei jedem Laden neu. */
export const useForwardedKeys = (frame: RefObject<HTMLIFrameElement | null>) =>
  useEffect(() => {
    const element = frame.current;
    const forward = (event: KeyboardEvent) => {
      if (event.defaultPrevented || !isAppKey(event)) return;
      if (!document.dispatchEvent(new KeyboardEvent("keydown", event))) event.preventDefault();
    };
    const watch = () => element?.contentDocument?.addEventListener("keydown", forward);
    watch();
    element?.addEventListener("load", watch);
    return () => element?.removeEventListener("load", watch);
  }, [frame]);
