import { cleanup, render } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { type Hovered, LinkStatus, movesRight, roomRight } from "./link-guard";

const target = { before: "https://", host: "portal.example", after: "/", warning: null };

/** Die Mail von x 100 bis 800; die Zeile, 200 breit, unten im Fenster von y 860 bis 888. */
const at = (link: Hovered["link"]): Hovered => ({ target, left: 100, width: 700, link });
const line = { left: 100, right: 300, top: 860, bottom: 888 };

describe("movesRight", () => {
  it("bleibt links, solange sie den Link nicht verdeckt", () => {
    expect(movesRight(at({ left: 120, right: 160, top: 400, bottom: 420 }), line)).toBe(false);
    expect(movesRight(at({ left: 400, right: 440, top: 870, bottom: 889 }), line)).toBe(false);
  });

  it("weicht nach rechts aus, wenn sie links einen Link in der untersten Zeile verdeckt", () => {
    expect(movesRight(at({ left: 120, right: 160, top: 870, bottom: 889 }), line)).toBe(true);
  });

  it("bleibt links, wenn der Link auch rechts darunter läge", () => {
    expect(movesRight(at({ left: 100, right: 800, top: 870, bottom: 910 }), line)).toBe(false);
  });

  it("weicht mit einem langen Ziel nach rechts aus und wird so schmal wie der Platz dort", () => {
    const long = { left: 100, right: 800, top: 860, bottom: 888 };
    const hier = at({ left: 120, right: 160, top: 870, bottom: 889 });
    expect(movesRight(hier, long)).toBe(true);
    expect(roomRight(hier)).toBe(632);
  });

  it("bleibt links, wenn rechts weniger als ein Drittel der Mail frei ist", () => {
    const long = { left: 100, right: 800, top: 860, bottom: 888 };
    // 700 / 3 ≈ 233; rechts frei sind, ohne die 8 px Abstand zum Link, 192 und 242.
    expect(movesRight(at({ left: 120, right: 600, top: 870, bottom: 889 }), long)).toBe(false);
    expect(movesRight(at({ left: 120, right: 550, top: 870, bottom: 889 }), long)).toBe(true);
  });

  it("weicht wie bisher aus, wenn die ganze Zeile rechts Platz hat", () => {
    // Frei rechts 220: weniger als ein Drittel, aber genug für die Zeile (200).
    expect(movesRight(at({ left: 250, right: 580, top: 870, bottom: 889 }), line)).toBe(true);
  });

  it("liest die Seiten eines DOMRect, das sich nicht mit ... kopieren lässt", () => {
    expect(
      movesRight(
        at({ left: 120, right: 160, top: 870, bottom: 889 }),
        new DOMRect(100, 860, 200, 28),
      ),
    ).toBe(true);
  });
});

describe("LinkStatus", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  /** Wo die Zeile steht: links ihre linke Kante, rechts ihr Abstand zum rechten Fensterrand. */
  const place = (element: HTMLElement) => ({
    left: element.style.left,
    right: element.style.right,
    maxWidth: element.style.maxWidth,
  });

  it("misst ein neues Ziel links, nachdem sie für das vorige rechts stand", () => {
    // jsdom zeichnet nicht: Die Zeile steht links unter der Mail, wie in `line` oben.
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(
      new DOMRect(100, 860, 200, 28),
    );
    const bottom = at({ left: 120, right: 160, top: 870, bottom: 889 });
    const { container, rerender } = render(createElement(LinkStatus, { hovered: bottom }));
    const status = () => container.firstElementChild as HTMLElement;
    expect(place(status()).maxWidth).toBe("632px");

    rerender(
      createElement(LinkStatus, { hovered: at({ left: 120, right: 160, top: 400, bottom: 420 }) }),
    );
    expect(place(status())).toEqual({ left: "100px", right: "", maxWidth: "700px" });
  });
});
