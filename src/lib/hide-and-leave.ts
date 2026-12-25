import { flushDrafts } from "./draft-flush";

/**
 * Zu sehen und zu bedienen ist sofort nichts mehr. Vorher wird aber fertig, was ein offener Entwurf
 * gerade speichert; das Verlassen der Seite bräche es ab.
 */
export const hideAndLeave = (leave: () => void) => {
  // Sonst löst die Eingabetaste noch den Knopf aus, der gerade den Fokus hat. Liegt der Fokus in
  // einem Rahmen, ist das hier der Rahmen.
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  document.body.hidden = true;
  void flushDrafts().then(leave);
};
