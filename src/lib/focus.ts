/**
 * Keeps the keyboard's place on the page: which elements take the focus, and where it goes when
 * the one that had it is deleted.
 */

/**
 * Whether an element takes the focus: not a hidden input, not a disabled one (also through a
 * `fieldset`), not one out of the tab order, not one the browser does not show (it would not take
 * the focus).
 * `opacity: 0` counts as shown. A browser without `checkVisibility` (Safari before 17.4, jsdom)
 * counts all as shown.
 */
export const takesFocus = (element: HTMLElement) =>
  !element.matches(":disabled, [tabindex^='-'], input[type='hidden']") &&
  (element.checkVisibility?.({ visibilityProperty: true }) ?? true);

/**
 * What may stand in: a link or button. Not a field, although it takes the focus: the shortcuts
 * rest there (use-shortcuts.ts), and on a phone the keyboard would come up.
 */
const STAND_IN = "a[href], button";
/** The chat's channels are a `nav` of links. */
const LIST = "ul, ol, nav, [role='list']";
const DIALOG = "[role='dialog'], [role='alertdialog']";
/** The app's own bars (app-shell.tsx): from there one leaves the page, so nothing there stands in. */
const APP_BAR = "[data-app-bar]";
/** Hands the focus on itself when it closes: writing a mail (composer-draft.ts, `useFocusAfter`). */
const OWN_FOCUS = "[data-own-focus]";

/** The links and buttons of `place`, first those after `from`, then those before, nearest first. */
const neighbours = (from: HTMLElement, place: Element | null): HTMLElement[] => {
  const all = Array.from(place?.querySelectorAll<HTMLElement>(STAND_IN) ?? []);
  const isAfter = (element: HTMLElement) =>
    Boolean(from.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING);
  const others = all.filter((element) => element !== from && !element.closest(APP_BAR));
  return [...others.filter(isAfter), ...others.filter((element) => !isAfter(element)).reverse()];
};

/**
 * What can take the focus in place of `owner` once it is gone, best first: its neighbours in its
 * list; those in its dialog or in the page's content; those of the entry marked as open, for
 * an `owner` that belongs to it ("…" over the open channel); any on the page. All of them, hidden
 * ones too: a row's other buttons go with it, and a phone shows the list only once the entry closes.
 * None in what hands the focus on itself.
 */
export const standInsFor = (owner: HTMLElement): HTMLElement[] => {
  if (owner.closest(OWN_FOCUS)) return [];
  // The last one is the innermost: the sidebar's view comes before the entry in its list.
  const opened = Array.from(
    document.querySelectorAll<HTMLElement>("[aria-current='page'], [aria-current='true']"),
  ).reverse();
  return [
    ...neighbours(owner, owner.closest(LIST)),
    ...neighbours(owner, owner.closest(`${DIALOG}, main`)),
    ...opened.flatMap((entry) => neighbours(entry, entry.closest(LIST))),
    ...neighbours(owner, document.body),
  ];
};

/** The browser drops the focus of a removed element; Radix moves it to the dialog around it. */
const isFocusLost = () => {
  const active = document.activeElement;
  return !active || active === document.body || active.matches(DIALOG);
};

/**
 * Focuses `owner`, or the first stand-in if it is gone. What a question deletes often goes only
 * with the server's answer, so it goes on watching: gone with the focus still on it, the next one
 * takes it, until the focus moves elsewhere. False if nothing is left to focus.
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
  };
  const observer = new MutationObserver(() => {
    if (target.isConnected) return;
    stop();
    if (isFocusLost()) holdFocus(target, standIns);
  });
  // With the target gone it is Radix that moved it, see above; the observer decides then.
  const onMoved = () => {
    if (target.isConnected) stop();
  };
  observer.observe(document.body, { childList: true, subtree: true });
  document.addEventListener("focusin", onMoved);
  return true;
};
