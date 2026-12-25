/** Welche Zeile den Fokus bekommt, wenn die Auswahlleiste geht: nur eine, die gerade zu sehen ist (#751). */
import { afterEach, expect, it, vi } from "vitest";
import { focusFirst } from "./use-bar-focus";

afterEach(() => {
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

/** Eine Liste, 200 px hoch und um `scrolled` gescrollt, mit fünf Zeilen zu je 100 px. */
const list = (scrolled: number) => {
  const rows = [0, 1, 2, 3, 4].map((row) => `<li id="r${row}"><a href="#r">${row}</a></li>`);
  document.body.innerHTML = `<ul>${rows.join("")}</ul>`;
  const place = (node: Element, top: number, height: number) =>
    vi.spyOn(node, "getBoundingClientRect").mockReturnValue(new DOMRect(0, top, 300, height));
  const ul = document.querySelector("ul")!;
  place(ul, 0, 200);
  for (const [row, link] of [...ul.querySelectorAll("a")].entries())
    place(link, row * 100 - scrolled, 100);
  return ul;
};

it("die gewählte Zeile, wenn sie zu sehen ist", () => {
  focusFirst(list(100), ["#r2 a", "li a"]);
  expect(document.activeElement?.textContent).toBe("2");
});

it.each(["#r0 a", "#nicht-gezeichnet a"])(
  "sonst die oberste sichtbare, damit die Liste nicht springt (%s)",
  (picked) => {
    const focus = vi.spyOn(HTMLElement.prototype, "focus");
    focusFirst(list(200), [picked, "li a"]);
    expect(document.activeElement?.textContent).toBe("2");
    expect(focus).toHaveBeenCalledExactlyOnceWith({ preventScroll: true });
  },
);

it("auch eine gewählte Zeile unter dem sichtbaren Teil zieht den Fokus nicht zu sich", () => {
  focusFirst(list(0), ["#r4 a", "li a"]);
  expect(document.activeElement?.textContent).toBe("0");
});

it("in einer Liste, niedriger als eine halbe Zeile, nimmt ihn die angeschnittene Zeile", () => {
  const ul = list(0);
  vi.spyOn(ul, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 300, 35));
  focusFirst(ul, ["#nicht-gezeichnet a", "li a"]);
  expect(document.activeElement?.textContent).toBe("0");
});

it.each([
  ["hinter der Leiste", "#r1 a"],
  ["unter dem Rahmen", "#r4 a"],
])("scrollt ein Rahmen samt Kopf (Handy), zählt eine Zeile %s nicht als sichtbar", (_, picked) => {
  const ul = list(100);
  const frame = document.createElement("div");
  frame.dataset.listScroller = "";
  document.body.append(frame);
  frame.append(ul);
  frame.style.setProperty("scroll-padding-top", "80px");
  vi.spyOn(ul, "getBoundingClientRect").mockReturnValue(new DOMRect(0, -100, 300, 500));
  vi.spyOn(frame, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 300, 250));
  focusFirst(ul, [picked, "li a"]);
  expect(document.activeElement?.textContent).toBe("2");
});
