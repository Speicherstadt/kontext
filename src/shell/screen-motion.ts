/**
 * Die Bewegung zwischen zwei Ansichten am Handy, als View Transition: Der Browser hält die alte als Bild
 * fest, und beide gleiten gemeinsam (styles.css, `::view-transition-…`). Der Router hätte dafür
 * `defaultViewTransition`, gibt den Übergang aber nicht heraus; gebraucht wird er, um ihn bei einem Tipp
 * zu beenden und seine Absage abzufangen.
 */
import type { AnyRouter } from "@tanstack/react-router";
import { areBeside, slideBetween } from "./screen-slide";

/** Ohne Typen wüsste die Animation die Richtung nicht; ältere Browser wechseln sofort. */
const canSlide = () =>
  typeof document.startViewTransition === "function" &&
  CSS.supports("selector(:active-view-transition-type(a))") &&
  window.matchMedia("(width < 48rem) and (prefers-reduced-motion: no-preference)").matches;

/** Was gleitet, als Typen des Übergangs; nichts, wenn die Ansicht bleibt. */
const typesFor = ({ state }: AnyRouter): string[] => {
  // Die Seite, die gerade dasteht: Die Adresse nennt schon die nächste.
  const from = state.matches.at(-1);
  const to = state.location;
  if (!from || to.state.restored) return [];
  const slide = slideBetween(from, to);
  return slide ? [slide, ...(areBeside(from, to) ? ["beside"] : [])] : [];
};

/** Was gleitet, nimmt keine Tipps an. Wer schon weitertippt, trifft so die neue Ansicht. */
const endOnTouch = (transition: ViewTransition) => {
  const end = () => transition.skipTransition();
  window.addEventListener("pointerdown", end, { capture: true });
  const rest = () => window.removeEventListener("pointerdown", end, { capture: true });
  transition.finished.then(rest, rest);
};

export const slideScreens = (router: AnyRouter) => {
  // Ob der Browser den Schritt im Verlauf schon selbst zeigt (Wisch vom Rand unter iOS und Android):
  // Ein zweites Gleiten danach wirkte wie ein Ruckler.
  const browser = { moved: false };
  window.addEventListener(
    "popstate",
    (event) => {
      browser.moved = event.hasUAVisualTransition === true;
    },
    // Vor dem Router, der auf dasselbe Ereignis hin die Seite wechselt.
    { capture: true },
  );
  router.startViewTransition = async (update) => {
    const types = browser.moved || !canSlide() ? [] : typesFor(router);
    browser.moved = false;
    if (!types.length) return update();
    const transition = document.startViewTransition({ update, types });
    // Abgesagt wird sie, wenn die nächste beginnt oder das Fenster verdeckt ist: kein Fehler.
    transition.ready.catch(() => undefined);
    endOnTouch(transition);
    await transition.updateCallbackDone;
  };
};
