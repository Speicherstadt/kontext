import { afterEach, describe, expect, it, vi } from "vitest";
import { watchMenu } from "./link-guard";

afterEach(() => {
  document.body.replaceChildren();
});

/** A mail's page with one link, watched as the frame's document is; the frame sits at 100/50. */
const watched = () => {
  const page = document.implementation.createHTMLDocument("Mail");
  page.body.innerHTML = `<p><a href="https://portal.example/rechnung">Rechnung ansehen</a></p>`;
  const setMenu = vi.fn();
  const frame = { getBoundingClientRect: () => ({ left: 100, top: 50 }) } as HTMLIFrameElement;
  watchMenu(page, frame, setMenu);
  const link = page.querySelector("a") as HTMLAnchorElement;
  return { link, setMenu };
};

const pointer = (type: string, pointerType: string, init: MouseEventInit = {}) => {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, ...init });
  Object.defineProperty(event, "pointerType", { value: pointerType });
  return event;
};

describe("watchMenu", () => {
  it("opens the link's menu on a right-click, at the pointer in the window", () => {
    const { link, setMenu } = watched();
    const click = pointer("contextmenu", "mouse", { clientX: 20, clientY: 10, button: 2 });
    link.dispatchEvent(click);

    expect(click.defaultPrevented).toBe(true);
    expect(setMenu).toHaveBeenLastCalledWith(
      expect.objectContaining({
        href: "https://portal.example/rechnung",
        place: { x: 120, y: 60, fromKeyboard: false },
      }),
    );
  });

  it("leaves a long press to the system, though Safari on an iPad names no finger", () => {
    const { link, setMenu } = watched();
    link.dispatchEvent(pointer("pointerdown", "touch", { clientX: 20, clientY: 10 }));
    const press = pointer("contextmenu", "mouse", { clientX: 20, clientY: 10 });
    link.dispatchEvent(press);

    expect(press.defaultPrevented).toBe(false);
    expect(setMenu).not.toHaveBeenCalledWith(expect.objectContaining({ href: expect.any(String) }));
  });

  it("opens from the keyboard after a finger's tap", () => {
    const { link, setMenu } = watched();
    link.dispatchEvent(pointer("pointerdown", "touch", { clientX: 20, clientY: 10 }));
    const key = pointer("contextmenu", "", { clientX: 20, clientY: 10, button: -1 });
    link.dispatchEvent(key);

    expect(key.defaultPrevented).toBe(true);
    expect(setMenu).toHaveBeenLastCalledWith(expect.objectContaining({ href: expect.any(String) }));
  });
});
