/**
 * Hält den Platz der Tastatur auf der Seite: welche Elemente den Fokus nehmen und wohin er geht,
 * wenn das Element gelöscht wird, das ihn hatte.
 */

/**
 * Ob ein Element den Fokus nimmt: kein verstecktes Feld, kein gesperrtes (auch durch ein
 * `fieldset`), keines außerhalb der Tab-Reihenfolge und keines, das der Browser nicht zeigt.
 * `opacity: 0` zählt als sichtbar. Ohne `checkVisibility` (Safari vor 17.4, jsdom) zählen alle als
 * sichtbar.
 */
export const takesFocus = (element: HTMLElement) =>
  !element.matches(":disabled, [tabindex^='-'], input[type='hidden']") &&
  (element.checkVisibility?.({ visibilityProperty: true }) ?? true);

/**
 * Was einspringt. Kein Textfeld, obwohl es den Fokus nimmt: Dort ruhen die Tastenkürzel
 * (use-shortcuts.ts), und am Handy ginge die Tastatur auf.
 */
const STAND_IN = "a[href], button";
/**
 * Springt nur in der Liste des Auslösers ein und erst nach deren Links und Knöpfen, weil die
 * Kürzel auch hier meist ruhen. Die Kalender der Seitenleiste haben nichts anderes.
 */
const CHECKBOX = "input[type='checkbox']";
/** Die Kanäle im Chat sind ein `nav` aus Links. */
const LIST = "ul, ol, nav, [role='list']";
const DIALOG = "[role='dialog'], [role='alertdialog']";
/** Die Leisten der App (app-shell.tsx): Sie führen von der Seite weg, dort springt nichts ein. */
const APP_BAR = "[data-app-bar]";
/** Gibt den Fokus beim Schließen selbst weiter: das Schreiben einer Mail (composer-draft.ts). */
const OWN_FOCUS = "[data-own-focus]";

/** Was in `place` einspringen kann: erst die nach `from`, dann die davor, je das nächste zuerst. */
const neighbours = (
  from: HTMLElement,
  place: Element | null,
  selector = STAND_IN,
): HTMLElement[] => {
  const all = Array.from(place?.querySelectorAll<HTMLElement>(selector) ?? []);
  const isAfter = (element: HTMLElement) =>
    Boolean(from.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING);
  const others = all.filter((element) => element !== from && !element.closest(APP_BAR));
  return [...others.filter(isAfter), ...others.filter((element) => !isAfter(element)).reverse()];
};

/**
 * Die Nachbarn der offenen Einträge in ihrer Liste. Steht einer dort allein (der einzige Kontakt
 * unter „H“), die auf der Seite.
 */
const openedNeighbours = () =>
  Array.from(document.querySelectorAll<HTMLElement>("[aria-current='page'], [aria-current='true']"))
    .filter((entry) => !entry.closest(APP_BAR))
    // Der letzte ist der innerste: Die Ansicht der Seitenleiste steht vor dem Eintrag ihrer Liste.
    .reverse()
    .flatMap((entry) => {
      const inList = neighbours(entry, entry.closest(LIST));
      return inList.length > 0 ? inList : neighbours(entry, document.body);
    });

/**
 * Was den Fokus statt `owner` nehmen kann, wenn es ihn nicht mehr gibt, das beste zuerst: seine
 * Nachbarn in der Liste, dann die im Dialog oder im Inhalt der Seite. Danach, was der Liste auf der
 * Seite folgt (die nächste Gruppe der Aufgaben); steht `owner` in keiner („…“ über dem offenen
 * Kanal), zählt stattdessen der offene Eintrag. Auch Verborgenes zählt mit: Die übrigen Knöpfe der
 * Zeile gehen mit ihr, und am Handy erscheint die Liste erst, wenn der Eintrag schließt. Nichts in
 * einem Bereich, der den Fokus selbst weitergibt.
 */
export const standInsFor = (owner: HTMLElement): HTMLElement[] => {
  if (owner.closest(OWN_FOCUS)) return [];
  const list = owner.closest(LIST);
  return [
    ...neighbours(owner, list),
    ...neighbours(owner, list, CHECKBOX),
    ...neighbours(owner, owner.closest(`${DIALOG}, main`)),
    ...(list ? [] : openedNeighbours()),
    ...neighbours(owner, document.body),
  ];
};

/** Verschwindet ein Element, verwirft der Browser den Fokus; Radix setzt ihn auf den Dialog darum. */
const isFocusLost = () => {
  const active = document.activeElement;
  return !active || active === document.body || active.matches(DIALOG);
};

/**
 * Fokussiert `owner` oder, wenn es ihn nicht mehr gibt, den ersten Ersatz. Was eine Rückfrage
 * löscht, verschwindet oft erst mit der Antwort des Servers. Deshalb schaut es weiter zu:
 * Verschwindet das Ziel mit dem Fokus, nimmt ihn der nächste, bis ihn jemand woanders hinsetzt.
 * `false`, wenn nichts mehr da ist.
 */
export const holdFocus = (owner: HTMLElement, standIns: HTMLElement[]): boolean => {
  const target = owner.isConnected
    ? owner
    : standIns.find((element) => element.isConnected && takesFocus(element));
  if (!target) return false;
  target.focus();
  const stop = () => {
    observer.disconnect();
    document.removeEventListener("focusin", onMoved);
    document.removeEventListener("click", onMoved, true);
  };
  const observer = new MutationObserver(() => {
    if (target.isConnected) return;
    stop();
    if (isFocusLost()) holdFocus(target, standIns);
  });
  // Ist das Ziel schon weg, hat Radix den Fokus gesetzt (siehe oben); dann entscheidet `observer`.
  const onMoved = () => {
    if (target.isConnected && document.activeElement !== target) stop();
  };
  observer.observe(document.body, { childList: true, subtree: true });
  document.addEventListener("focusin", onMoved);
  // Ein Klick ins Leere nimmt den Fokus weg, ohne `focusin`; ein Tipp am Handy lässt ihn stehen.
  document.addEventListener("click", onMoved, true);
  return true;
};
