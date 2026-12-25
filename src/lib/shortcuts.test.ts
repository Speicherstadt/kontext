import { describe, expect, it } from "vitest";
import {
  isAppKey,
  isApple,
  isSearchKey,
  isTyping,
  SHORTCUTS,
  shortcutCaps,
  shortcutKey,
} from "./shortcuts";

describe("shortcuts", () => {
  it("ignores keys while typing", () => {
    expect(isTyping(document.createElement("input"))).toBe(true);
    expect(isTyping(document.createElement("textarea"))).toBe(true);
    const editor = document.createElement("div");
    editor.setAttribute("contenteditable", "true");
    const inside = document.createElement("p");
    editor.append(inside);
    expect(isTyping(inside)).toBe(true);
    expect(isTyping(document.createElement("button"))).toBe(false);
    expect(isTyping(null)).toBe(false);
  });
  it("leaves Ctrl, Alt and Cmd to the browser", () => {
    const base = { ctrlKey: false, metaKey: false, altKey: false };
    expect(shortcutKey({ ...base, key: "j" })).toBe("j");
    expect(shortcutKey({ ...base, key: "U" })).toBe("U");
    expect(shortcutKey({ ...base, key: "c", ctrlKey: true })).toBeNull();
    expect(shortcutKey({ ...base, key: "r", metaKey: true })).toBeNull();
    expect(shortcutKey({ ...base, key: "Escape" })).toBe("esc");
    expect(shortcutKey({ ...base, key: "ArrowLeft" })).toBe("left");
  });
  it("takes from a mail's frame only the keys the app acts on, and only as pressed by a person", () => {
    const base = { isTrusted: true, ctrlKey: false, metaKey: false, altKey: false };
    for (const key of ["j", "e", "#", "U", "?", "Escape", "z", "0", "1"])
      expect(isAppKey({ ...base, key })).toBe(true);
    expect(isAppKey({ ...base, key: "z", ctrlKey: true })).toBe(true);
    expect(isAppKey({ ...base, key: "P", metaKey: true })).toBe(true);
    // Scrollen, Links öffnen, Kopieren, Weitergehen: das macht der Browser in der Mail.
    for (const key of [" ", "Enter", "Tab", "PageDown", "ArrowDown", "Strg+Enter"])
      expect(isAppKey({ ...base, key })).toBe(false);
    for (const key of ["c", "a", "Enter"])
      expect(isAppKey({ ...base, key, ctrlKey: true })).toBe(false);
    expect(isAppKey({ ...base, key: "e", altKey: true })).toBe(false);
    expect(isAppKey({ ...base, key: "e", isTrusted: false })).toBe(false);
  });
  it("names an action's keys as caps", () => {
    const pc = { apple: false, ctrl: "Strg" };
    expect(shortcutCaps("archive", pc)).toEqual(["E"]);
    expect(shortcutCaps("delete", pc)).toEqual(["#"]);
    expect(shortcutCaps("unread", pc)).toEqual(["⇧", "U"]);
    expect(shortcutCaps("send", pc)).toEqual(["Strg", "Enter"]);
    expect(shortcutCaps("send", { apple: false, ctrl: "Ctrl" })).toEqual(["Ctrl", "Enter"]);
    expect(shortcutCaps("send", { apple: true, ctrl: "Strg" })).toEqual(["⌘", "Enter"]);
    // In einer Kombination ist der Großbuchstabe nur die Taste: Strg+K geht ohne Umschalt.
    expect(shortcutCaps("searchAll", pc)).toEqual(["Strg", "K"]);
    expect(shortcutCaps("searchAll", { apple: true, ctrl: "Strg" })).toEqual(["⌘", "K"]);
    // The first of several: "z", not Ctrl+Z.
    expect(shortcutCaps("undo", pc)).toEqual(["Z"]);
  });
  it("nennt „Rückgängig“ einmal, für die ganze App", () => {
    const undo = SHORTCUTS.filter(({ keys }) => keys.includes("z"));
    expect(undo).toEqual([{ group: "general", keys: ["z", "Strg+Z"], action: "undo" }]);
  });
  it("knows Apple devices by their platform", () => {
    expect(isApple("MacIntel")).toBe(true);
    expect(isApple("iPhone")).toBe(true);
    expect(isApple("Win32")).toBe(false);
    expect(isApple("Linux x86_64")).toBe(false);
  });
  it("erkennt Strg+K, auf Apple-Geräten nur Cmd+K", () => {
    const base = { key: "k", ctrlKey: false, metaKey: false, altKey: false, shiftKey: false };
    expect(isSearchKey({ ...base, ctrlKey: true }, false)).toBe(true);
    expect(isSearchKey({ ...base, key: "K", ctrlKey: true }, false)).toBe(true);
    expect(isSearchKey({ ...base, metaKey: true }, true)).toBe(true);
    // Strg+K löscht auf dem Mac in jedem Textfeld bis zum Zeilenende.
    expect(isSearchKey({ ...base, ctrlKey: true }, true)).toBe(false);
    expect(isSearchKey(base, false)).toBe(false);
    expect(isSearchKey({ ...base, ctrlKey: true, shiftKey: true }, false)).toBe(false);
    expect(isSearchKey({ ...base, ctrlKey: true, altKey: true }, false)).toBe(false);
    // Füllt Chrome ein Feld selbst aus, schickt es ein keydown ohne Taste.
    const autofill = new Event("keydown") as KeyboardEvent;
    expect(isSearchKey(autofill, false)).toBe(false);
    expect(isSearchKey(autofill, true)).toBe(false);
  });
  it("has no key twice in one group", () => {
    for (const group of ["general", "mail", "calendar", "contacts"]) {
      const keys = SHORTCUTS.filter((s) => s.group === group).flatMap((s) => s.keys);
      expect(new Set(keys).size).toBe(keys.length);
    }
  });
});
