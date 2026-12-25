/**
 * Keyboard shortcuts, like in Gmail: single keys, only while no text field has the focus. The
 * list is data, so the help dialog and the settings page show the same thing the app does.
 */

/** Typing in a field (or the mail editor) never triggers a shortcut. */
export const isTyping = (target: EventTarget | null): boolean => {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.isContentEditable ||
    ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName) ||
    target.closest("[contenteditable=true]") !== null
  );
};

/**
 * An open dialog has the keyboard, a question (an `alertdialog`, confirm.tsx) as much as any other:
 * the page's own keys rest until it is closed.
 */
export const dialogOpen = (): boolean =>
  document.querySelector('[role="dialog"], [role="alertdialog"]') !== null;

/** Ein offenes Menü nimmt Esc für sich, wie ein Dialog. */
export const menuOpen = (): boolean => document.querySelector('[role="menu"]') !== null;

/** Eine offene Auswahlliste (Select) springt beim Tippen zum passenden Eintrag. */
export const listOpen = (): boolean => document.querySelector('[role="listbox"]') !== null;

/** Sind Mails ausgewählt (selection-bar.tsx), gilt Esc zuerst der Auswahl. */
export const selectionOpen = (): boolean => document.querySelector("[data-selection-bar]") !== null;

/**
 * The key a shortcut is named by ("j", "U", "#", "esc", "left"); none while Ctrl, Alt or Cmd is
 * held, those belong to the browser.
 */
export const shortcutKey = (event: {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
}): string | null => {
  if (event.ctrlKey || event.metaKey || event.altKey) return null;
  return NAMES[event.key] ?? event.key;
};

const NAMES: Record<string, string> = { Escape: "esc", ArrowLeft: "left", ArrowRight: "right" };

/**
 * Strg+K, auf Apple-Geräten Cmd+K (dort löscht Strg+K in Textfeldern bis zum Zeilenende): die Suche
 * über alles, anders als die einzelnen Tasten auch beim Tippen. Der Editor belegt es nicht
 * (@tiptap/extension-link hat kein Kürzel), Chrome und Firefox lassen es der Seite.
 */
export const isSearchKey = (
  event: { key: string; ctrlKey: boolean; metaKey: boolean; altKey: boolean; shiftKey: boolean },
  apple: boolean,
): boolean =>
  // Zuletzt die Taste: Ein keydown vom automatischen Ausfüllen (Chrome) hat keine.
  event.ctrlKey === !apple &&
  event.metaKey === apple &&
  !event.altKey &&
  !event.shiftKey &&
  event.key.toLowerCase() === "k";

export type ShortcutGroup = "general" | "mail" | "calendar" | "contacts";

export type ShortcutAction =
  | "help"
  | "searchAll"
  | "start"
  | "apps"
  | "compose"
  | "send"
  | "search"
  | "nextPrev"
  | "reply"
  | "replyAll"
  | "forward"
  | "archive"
  | "snooze"
  | "delete"
  | "flag"
  | "spam"
  | "unread"
  | "undo"
  | "select"
  | "clearSelection"
  | "print"
  | "newTask"
  | "discuss"
  | "close"
  | "newEvent"
  | "today"
  | "prevNext"
  | "views"
  | "newContact";

/** Every shortcut with its group; `keys` as shown in the help ("j / k"). */
export const SHORTCUTS: { group: ShortcutGroup; keys: string[]; action: ShortcutAction }[] = [
  { group: "general", keys: ["?"], action: "help" },
  // Überall, auch in Textfeldern (features/search/global-search.tsx).
  { group: "general", keys: ["Strg+K"], action: "searchAll" },
  { group: "general", keys: ["0"], action: "start" },
  { group: "general", keys: ["1", "2", "3", "4", "5"], action: "apps" },
  // Was eine Meldung gerade anbietet, außerhalb von Textfeldern (components/use-undo-keys.ts).
  { group: "general", keys: ["z", "Strg+Z"], action: "undo" },
  { group: "mail", keys: ["c"], action: "compose" },
  // Inside the mail being written, unlike the single keys (composer.tsx).
  { group: "mail", keys: ["Strg+Enter"], action: "send" },
  { group: "mail", keys: ["/"], action: "search" },
  { group: "mail", keys: ["j", "k"], action: "nextPrev" },
  { group: "mail", keys: ["r"], action: "reply" },
  { group: "mail", keys: ["a"], action: "replyAll" },
  { group: "mail", keys: ["f"], action: "forward" },
  { group: "mail", keys: ["e"], action: "archive" },
  { group: "mail", keys: ["w"], action: "snooze" },
  { group: "mail", keys: ["#"], action: "delete" },
  { group: "mail", keys: ["s"], action: "flag" },
  { group: "mail", keys: ["!"], action: "spam" },
  { group: "mail", keys: ["U"], action: "unread" },
  { group: "mail", keys: ["x"], action: "select" },
  { group: "mail", keys: ["p"], action: "print" },
  { group: "mail", keys: ["t"], action: "newTask" },
  { group: "mail", keys: ["b"], action: "discuss" },
  { group: "mail", keys: ["Esc"], action: "close" },
  { group: "calendar", keys: ["c"], action: "newEvent" },
  { group: "calendar", keys: ["t"], action: "today" },
  { group: "calendar", keys: ["←", "→"], action: "prevNext" },
  { group: "calendar", keys: ["d", "w", "m", "l"], action: "views" },
  { group: "calendar", keys: ["p"], action: "print" },
  { group: "contacts", keys: ["c"], action: "newContact" },
  { group: "contacts", keys: ["/"], action: "search" },
  { group: "contacts", keys: ["Esc"], action: "clearSelection" },
];

/** Die einzelnen Tasten daraus; mit den Pfeilen scrollt man in einer Mail. */
const SINGLE_KEYS = new Set(
  SHORTCUTS.flatMap(({ keys }) => keys)
    .filter((key) => !/[+←→]/.test(key))
    .map((key) => (key === "Esc" ? "esc" : key)),
);

/**
 * Eine Taste, auf die die App hört, von einem Menschen gedrückt: ein Kürzel oder Strg+Z und Strg+P
 * (Cmd). Für den Frame einer Mail (components/use-forwarded-keys.ts); alles andere bleibt dort.
 */
export const isAppKey = (
  event: Parameters<typeof shortcutKey>[0] & { isTrusted: boolean },
): boolean => {
  if (!event.isTrusted) return false;
  const single = shortcutKey(event);
  if (single) return SINGLE_KEYS.has(single);
  return !event.altKey && ["z", "p"].includes(event.key.toLowerCase());
};

/** Apple devices (macOS, iOS, iPadOS) take ⌘ where others take Ctrl ("Strg"). */
export const isApple = (platform: string): boolean => /Mac|iPhone|iPad|iPod/.test(platform);

/** One part of a key as printed on the keyboard: a letter as its capital. */
const capsOf = (part: string, apple: boolean, ctrl: string): string[] => {
  if (part === "Strg") return [apple ? "⌘" : ctrl];
  if (/^\p{Ll}$/u.test(part)) return [part.toUpperCase()];
  return [part];
};

/**
 * The keys of an action's (first) shortcut as caps for a tooltip: "e" is [E], "U" [⇧][U],
 * "Strg+Enter" [Strg][Enter] or on Apple devices [⌘][Enter]. `ctrl` is the Ctrl key's name in
 * the app's language.
 */
export const shortcutCaps = (
  action: ShortcutAction,
  { apple, ctrl }: { apple: boolean; ctrl: string },
): string[] => {
  const key = SHORTCUTS.find((shortcut) => shortcut.action === action)?.keys[0];
  if (!key) return [];
  // A capital alone needs ⇧; in "Strg+K" it only names the key.
  if (/^\p{Lu}$/u.test(key)) return ["⇧", key];
  return key.split("+").flatMap((part) => capsOf(part, apple, ctrl));
};
