import { renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { fitAboveKeyboard, hiddenBelow, useVisibleHeight } from "./use-visible-height";

describe("hiddenBelow", () => {
  it("is nothing without a keyboard", () => {
    expect(hiddenBelow(844, { height: 844, offsetTop: 0 })).toBe(0);
  });

  it("is the keyboard's height when the page stays at its top (iOS)", () => {
    expect(hiddenBelow(844, { height: 508, offsetTop: 0 })).toBe(336);
  });

  it("subtracts how far the visible part has moved down the page", () => {
    expect(hiddenBelow(844, { height: 508, offsetTop: 100 })).toBe(236);
  });

  it("is nothing when the page itself got shorter (Android, resizes-content)", () => {
    expect(hiddenBelow(508, { height: 508, offsetTop: 0 })).toBe(0);
  });

  it("is nothing while the page springs back after a pull at its top (iOS)", () => {
    expect(hiddenBelow(844, { height: 844, offsetTop: -31 })).toBe(0);
  });

  it("is only the keyboard's height when the page springs back above one (iOS)", () => {
    expect(hiddenBelow(844, { height: 508, offsetTop: -31 })).toBe(336);
  });

  it("never goes below zero", () => {
    expect(hiddenBelow(800, { height: 800.4, offsetTop: 0.3 })).toBe(0);
  });
});

describe("fitAboveKeyboard", () => {
  it("leaves the app as high as the screen without a keyboard", () => {
    expect(fitAboveKeyboard(844, { height: 844, offsetTop: 0, scale: 1 })).toEqual({
      keyboardHeight: 0,
    });
  });

  it("leaves the height to CSS when the keyboard made the page shorter (Android, resizes-content)", () => {
    expect(fitAboveKeyboard(508, { height: 508, offsetTop: 0, scale: 1 })).toEqual({
      keyboardHeight: 0,
    });
  });

  it("takes the visible height when the keyboard shrinks what one sees (iOS)", () => {
    expect(fitAboveKeyboard(844, { height: 508, offsetTop: 0, scale: 1 })).toEqual({
      appHeight: 508,
      keyboardHeight: 336,
    });
  });

  it("leaves the page alone when zoomed in without a keyboard", () => {
    expect(fitAboveKeyboard(844, { height: 422, offsetTop: 200, scale: 2 })).toBeUndefined();
  });

  it("leaves the page alone when zoomed in with the keyboard open (iOS)", () => {
    expect(fitAboveKeyboard(844, { height: 254, offsetTop: 200, scale: 2 })).toBeUndefined();
  });
});

describe("useVisibleHeight", () => {
  const root = document.documentElement;

  /** Das iPhone, wie es sich meldet: was man sieht und wie weit die Seite gescrollt ist. */
  const phone = (height: number, offsetTop: number) => {
    const viewport = Object.assign(new EventTarget(), { height, offsetTop, scale: 1 });
    vi.stubGlobal("visualViewport", viewport);
    vi.stubGlobal("scrollY", offsetTop);
    vi.spyOn(root, "clientHeight", "get").mockReturnValue(844);
    const scrollTo = vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
    const { unmount } = renderHook(() => useVisibleHeight());
    viewport.dispatchEvent(new Event("scroll"));
    const appHeight = root.style.getPropertyValue("--app-height");
    const keyboard = root.style.getPropertyValue("--keyboard-height");
    unmount();
    return { appHeight, keyboard, scrollTo };
  };

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("lässt die Seite in Ruhe, wenn sie nach dem Ziehen nach unten zurückfedert (#783)", () => {
    const { appHeight, keyboard, scrollTo } = phone(844, -31);
    expect(scrollTo).not.toHaveBeenCalled();
    expect(appHeight).toBe("");
    expect(keyboard).toBe("0px");
  });

  it("greift auch über der Tastatur nicht in das Zurückfedern ein (#783)", () => {
    const { appHeight, keyboard, scrollTo } = phone(508, -31);
    expect(scrollTo).not.toHaveBeenCalled();
    expect(appHeight).toBe("508px");
    expect(keyboard).toBe("336px");
  });

  /** Der Fokus liegt im Element, dann kommt die Tastatur; was dabei in Sicht gescrollt wurde. */
  const scrolledFor = (html: string, height: number) => {
    document.body.innerHTML = html;
    const field = document.body.firstElementChild as HTMLElement;
    field.scrollIntoView = vi.fn();
    field.focus();
    expect(document.activeElement).toBe(field);
    const viewport = Object.assign(new EventTarget(), { height: 844, offsetTop: 0, scale: 1 });
    vi.stubGlobal("visualViewport", viewport);
    vi.spyOn(root, "clientHeight", "get").mockReturnValue(844);
    const { unmount } = renderHook(() => useVisibleHeight());
    viewport.height = height;
    viewport.dispatchEvent(new Event("resize"));
    viewport.dispatchEvent(new Event("scroll"));
    unmount();
    document.body.innerHTML = "";
    return vi.mocked(field.scrollIntoView).mock.calls;
  };

  it("holt das Feld einmal in Sicht, wenn die Tastatur kommt", () => {
    expect(scrolledFor("<input>", 508)).toEqual([[{ block: "nearest" }]]);
    expect(scrolledFor("<textarea></textarea>", 508)).toEqual([[{ block: "nearest" }]]);
  });

  it("holt das Feld auch in Sicht, wenn erst das Zurückscrollen der Seite die Tastatur zeigt", () => {
    document.body.innerHTML = "<input>";
    const field = document.body.firstElementChild as HTMLElement;
    field.scrollIntoView = vi.fn();
    field.focus();
    // Ganz nach oben geschoben: Unter dem sichtbaren Ausschnitt liegt nichts mehr von der Seite.
    const viewport = Object.assign(new EventTarget(), { height: 508, offsetTop: 336, scale: 1 });
    vi.stubGlobal("visualViewport", viewport);
    vi.spyOn(root, "clientHeight", "get").mockReturnValue(844);
    const { unmount } = renderHook(() => useVisibleHeight());
    viewport.dispatchEvent(new Event("resize"));
    expect(field.scrollIntoView).not.toHaveBeenCalled();
    viewport.offsetTop = 0;
    viewport.dispatchEvent(new Event("scroll"));
    expect(root.style.getPropertyValue("--app-height")).toBe("508px");
    viewport.dispatchEvent(new Event("scroll"));
    unmount();
    document.body.innerHTML = "";
    expect(field.scrollIntoView).toHaveBeenCalledOnce();
  });

  it("holt in einem langen Textfeld mit Formatierung die Zeile mit der Schreibmarke in Sicht", () => {
    document.body.innerHTML =
      '<div contenteditable="true" tabindex="0" data-show-caret><p>Jonas Weber</p><p>Werkstatt</p><p>Kiel</p></div>';
    const field = document.body.firstElementChild as HTMLElement;
    field.focus();
    document.getSelection()?.setPosition(field.children[1]!.firstChild, 4);
    const shown: (string | null)[] = [];
    const viewport = Object.assign(new EventTarget(), { height: 844, offsetTop: 0, scale: 1 });
    vi.stubGlobal("visualViewport", viewport);
    vi.spyOn(root, "clientHeight", "get").mockReturnValue(844);
    const { unmount } = renderHook(() => useVisibleHeight());
    for (const element of [field, ...field.children])
      element.scrollIntoView = () => shown.push(element.textContent);
    viewport.height = 508;
    viewport.dispatchEvent(new Event("resize"));
    unmount();
    document.body.innerHTML = "";
    // Das ganze Feld kann höher sein als der Platz über der Tastatur.
    expect(shown).toEqual(["Werkstatt"]);
  });

  it("scrollt nicht ohne Tastatur und nicht im Textfeld mit Formatierung", () => {
    expect(scrolledFor("<input>", 844)).toEqual([]);
    expect(scrolledFor('<div contenteditable="true" tabindex="0"></div>', 508)).toEqual([]);
  });

  it("holt die Seite zurück nach oben, wenn Safari sie zum Feld geschoben hat", () => {
    const { appHeight, scrollTo } = phone(508, 100);
    expect(scrollTo).toHaveBeenCalledWith(0, 0);
    expect(appHeight).toBe("508px");
  });
});
