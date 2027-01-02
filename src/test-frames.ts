import { act, within } from "@testing-library/react";
import { vi } from "vitest";

/**
 * jsdom misst nichts und kennt keinen ResizeObserver; der Frame misst sich, sobald sein Dokument da
 * ist (components/use-fitted-frame.ts). Ein eigener Ersatz des Tests bleibt.
 */
export const withResizeObserver = () => {
  if ("ResizeObserver" in globalThis) return;
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
};

/**
 * jsdom lädt kein `srcdoc`: Jeder Frame bekommt hier das Dokument, das sein `srcdoc` beschreibt,
 * unter der Adresse, an der die Prüfung der Links es erkennt (components/link-guard.tsx).
 * Zurückgenommen mit `vi.restoreAllMocks()`.
 */
export const loadFrames = () => {
  withResizeObserver();
  const loaded = new WeakMap<HTMLIFrameElement, { source: string; page: Document }>();
  vi.spyOn(HTMLIFrameElement.prototype, "contentDocument", "get").mockImplementation(function (
    this: HTMLIFrameElement,
  ) {
    const source = this.getAttribute("srcdoc") ?? "";
    const known = loaded.get(this);
    if (known?.source === source) return known.page;
    const page = new DOMParser().parseFromString(source, "text/html");
    Object.defineProperty(page, "URL", { value: "about:srcdoc" });
    loaded.set(this, { source, page });
    return page;
  });
};

/** Der Link mit diesem Text im Frame. */
export const framedLink = (frame: HTMLElement, text: string): HTMLElement =>
  within((frame as HTMLIFrameElement).contentDocument!.body).getByText(text, { selector: "a" });

/**
 * Löst das Ereignis am Link aus; true, wenn der Browser ihm noch folgt. Ohne `fireEvent`: Das
 * verlangt ein Fenster, und das Dokument aus `loadFrames` hat keins.
 */
export const follows = (link: HTMLElement, type: "click" | "contextmenu"): boolean => {
  const button = type === "contextmenu" ? 2 : 0;
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, button });
  act(() => void link.dispatchEvent(event));
  return !event.defaultPrevented;
};

/** Der Mauszeiger kommt auf den Link. */
export const pointAt = (link: HTMLElement) =>
  act(() => void link.dispatchEvent(new MouseEvent("pointerover", { bubbles: true })));
