import { act, render } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { withResizeObserver } from "@/test-frames";
import { MailFrame } from "./mail-frame";
import { fitScale } from "./use-fitted-frame";

describe("fitScale", () => {
  it("leaves a mail as it is when it fits", () => {
    expect(fitScale(360, 360)).toBe(1);
    expect(fitScale(200, 360)).toBe(1);
  });
  it("shrinks a wider mail to the frame's width", () => {
    expect(fitScale(600, 300)).toBe(0.5);
  });
  it("leaves it unscaled while the frame has no width yet", () => {
    expect(fitScale(600, 0)).toBe(1);
  });
});

describe("Frame einer Mail, bis ihr Dokument da ist", () => {
  beforeEach(withResizeObserver);
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  const page = (url: string, readyState: DocumentReadyState = "complete") => {
    const document = new DOMParser().parseFromString("<p>Hallo</p>", "text/html");
    Object.defineProperty(document, "URL", { value: url });
    Object.defineProperty(document, "readyState", { value: readyState });
    return document;
  };
  const openMail = () => {
    const shown = vi.spyOn(HTMLIFrameElement.prototype, "contentDocument", "get");
    shown.mockReturnValue(page("about:blank"));
    const props = { title: "Mail", source: "<p>Hallo</p>", dark: true, initialHeight: 120 };
    const { container } = render(createElement(MailFrame, props));
    return { shown, frame: container.querySelector("iframe")! };
  };
  const nextPicture = () =>
    act(() => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())));

  it("bleibt unsichtbar: Safari malt das leere Dokument im dunklen Design weiß", async () => {
    const { shown, frame } = openMail();
    await nextPicture();
    expect(frame.style.visibility).toBe("hidden");

    shown.mockReturnValue(page("about:srcdoc", "loading"));
    await nextPicture();
    expect(frame.style.visibility).toBe("hidden");
  });

  it("erscheint in seiner Höhe, ohne auf die Bilder der Mail zu warten", async () => {
    const { shown, frame } = openMail();
    // Ohne `load`: Das kommt erst nach dem letzten Bild.
    shown.mockReturnValue(page("about:srcdoc", "interactive"));
    await vi.waitFor(() => expect(frame.style.visibility).toBe(""));
    expect(frame.style.height).not.toBe("120px");
  });
});
