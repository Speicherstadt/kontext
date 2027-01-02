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
/** Die Leisten der App und „Zum Inhalt springen“ (src/shell): Dort springt nichts ein. */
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

/** Was `element` umgibt, von innen nach außen. */
const around = (element: Element | null): Element[] => {
  const parent = element?.parentElement;
  return parent ? [parent, ...around(parent)] : [];
};

/**
 * Die Nachbarn der offenen Einträge in ihrer Liste. Steht einer dort allein (der einzige Kontakt
 * unter „H“), die nächsten um die Liste herum.
 */
const openedNeighbours = () =>
  Array.from(document.querySelectorAll<HTMLElement>("[aria-current='page'], [aria-current='true']"))
    .filter((entry) => !entry.closest(APP_BAR))
    // Der letzte ist der innerste: Die Ansicht der Seitenleiste steht vor dem Eintrag ihrer Liste.
    .reverse()
    .flatMap((entry) => {
      const list = entry.closest(LIST);
      const places = [list, ...around(list)].map((place) => neighbours(entry, place));
      return places.find((found) => found.length > 0) ?? [];
    });

/**
 * Was den Fokus statt `owner` nehmen kann, wenn es ihn nicht mehr gibt, das beste zuerst: seine
 * Nachbarn in der Liste, dann von ihr aus nach außen, was ihr am nächsten steht (die nächste Gruppe
 * der Aufgaben vor der Ansicht daneben). Steht `owner` in keiner Liste („…“ über dem offenen Kanal),
 * die im Dialog oder im Inhalt der Seite, dann die des offenen Eintrags, dann alles auf der Seite.
 * Auch Verborgenes zählt mit: Die übrigen Knöpfe der Zeile gehen mit ihr, und am Handy erscheint die
 * Liste erst, wenn der Eintrag schließt. Nichts in einem Bereich, der den Fokus selbst weitergibt.
 */
export const standInsFor = (owner: HTMLElement): HTMLElement[] => {
  if (owner.closest(OWN_FOCUS)) return [];
  const list = owner.closest(LIST);
  if (list)
    return [
      ...neighbours(owner, list),
      ...neighbours(owner, list, CHECKBOX),
      ...around(list).flatMap((place) => neighbours(owner, place)),
    ];
  return [
    ...neighbours(owner, owner.closest(`${DIALOG}, main`)),
    ...openedNeighbours(),
    ...neighbours(owner, document.body),
  ];
};

/**
 * Wohin der Fokus zurückgeht, wenn ein Dialog schließt: zu dem, was ihn beim Öffnen hatte. Ein Eintrag
 * eines „…“-Menüs verschwindet mit dem Menü, dann zu dessen Knopf (Radix benennt das Menü nach ihm).
 * Ein Blatt, das mit der Wahl schließt, nennt seinen Knopf selbst (`data-opener`, message-actions.tsx).
 */
export const returnTarget = (): HTMLElement | null => {
  const active = document.activeElement;
  if (!(active instanceof HTMLElement) || active === document.body) return null;
  return openerOf(active);
};

/** Ein Untermenü nennt seinen Eintrag im Menü darüber, erst dieses den Knopf. */
const openerOf = (element: HTMLElement): HTMLElement => {
  const menu = element.closest<HTMLElement>('[role="menu"], [data-opener]');
  const opener = menu?.dataset.opener ?? menu?.getAttribute("aria-labelledby");
  const trigger = opener ? document.getElementById(opener) : null;
  return trigger ? openerOf(trigger) : element;
};

/** Verschwindet ein Element, verwirft der Browser den Fokus; Radix setzt ihn auf den Dialog darum. */
export const isFocusLost = () => {
  const active = document.activeElement;
  return !active || active === document.body || active.matches(DIALOG);
};

/** So lange darf die Ansicht auf sich warten lassen; später zöge der Fokus unerwartet um. */
const APPEARS_WITHIN_MS = 1000;

/**
 * Am Handy erscheint die Liste erst mit dem Übergang dorthin (src/shell/screen-motion.ts), kurz nachdem
 * der offene Eintrag verschwunden ist: Bis dahin ist noch kein Ersatz zu sehen.
 */
const holdFocusOnceShown = (owner: HTMLElement, standIns: HTMLElement[]) => {
  const observer = new MutationObserver(() => {
    if (!isFocusLost() || holdFocus(owner, standIns)) stop();
  });
  const timer = setTimeout(() => observer.disconnect(), APPEARS_WITHIN_MS);
  const stop = () => {
    observer.disconnect();
    clearTimeout(timer);
  };
  observer.observe(document.body, { subtree: true, attributeFilter: ["class"] });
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
    // Ging der ganze Dialog um das Ziel, gibt er den Fokus im nächsten Takt selbst zurück.
    if (!isFocusLost() || target.closest(DIALOG)) return;
    if (!holdFocus(target, standIns)) holdFocusOnceShown(target, standIns);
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

/**
 * Wer die Taste nach der Antwort noch hält, löst damit nichts mehr aus. Sonst drückten die
 * Wiederholungen den Ersatz, und ein gehaltenes Enter löschte einen Eintrag nach dem anderen.
 */
export const ignoreHeldKey = () => {
  const onKey = (event: KeyboardEvent) => {
    if (event.type === "keydown" && event.repeat) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    document.removeEventListener("keydown", onKey, true);
    document.removeEventListener("keyup", onKey, true);
  };
  document.addEventListener("keydown", onKey, true);
  document.addEventListener("keyup", onKey, true);
};
