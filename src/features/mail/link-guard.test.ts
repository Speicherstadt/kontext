import { describe, expect, it } from "vitest";
import { type Hovered, movesRight } from "./link-guard";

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

  it("liest die Seiten eines DOMRect, das sich nicht mit ... kopieren lässt", () => {
    expect(
      movesRight(
        at({ left: 120, right: 160, top: 870, bottom: 889 }),
        new DOMRect(100, 860, 200, 28),
      ),
    ).toBe(true);
  });
});
