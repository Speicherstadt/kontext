import { describe, expect, it } from "vitest";
import { edgeSpeed } from "./use-edge-scroll";

/** Sichtbar von 100 bis 700; der Rand ist 8 px breit, außerhalb gilt das volle Tempo (300 px/s). */
const VISIBLE = { top: 100, bottom: 700 };

/** Gedrückt an dieser Stelle und seitdem nirgends weiter innen. */
const at = (y: number) => ({ top: y, bottom: y });

describe("edgeSpeed", () => {
  it.each([
    { where: "in der Mitte", y: 400, speed: 0 },
    { where: "gerade vor dem unteren Rand", y: 692, speed: 0 },
    { where: "auf halbem Weg durch den unteren Rand", y: 696, speed: 150 },
    { where: "an der Unterkante", y: 700, speed: 300 },
    { where: "weit darunter", y: 2000, speed: 300 },
    { where: "gerade vor dem oberen Rand", y: 108, speed: 0 },
    { where: "auf halbem Weg durch den oberen Rand", y: 104, speed: -150 },
    { where: "weit darüber", y: -500, speed: -300 },
  ])("$where: $speed px/s", ({ y, speed }) => {
    expect(edgeSpeed(y, at(400), VISIBLE)).toBe(speed);
  });

  it("scrollt nicht, wenn man am Rand gedrückt hat und zur Seite oder zur Mitte zieht", () => {
    expect(edgeSpeed(110, at(110), VISIBLE)).toBe(0);
    expect(edgeSpeed(107, at(110), VISIBLE)).toBe(0);
    expect(edgeSpeed(130, at(110), VISIBLE)).toBe(0);
    expect(edgeSpeed(690, at(690), VISIBLE)).toBe(0);
    expect(edgeSpeed(670, at(690), VISIBLE)).toBe(0);
  });

  it("scrollt, wenn man vom Rand weiter nach außen zieht", () => {
    expect(edgeSpeed(102, at(110), VISIBLE)).toBe(-150);
    expect(edgeSpeed(698, at(690), VISIBLE)).toBe(150);
  });

  it("vergisst den Druck am Rand, sobald die Maus weiter innen war", () => {
    expect(edgeSpeed(700, { top: 400, bottom: 698 }, VISIBLE)).toBe(300);
    expect(edgeSpeed(100, { top: 102, bottom: 400 }, VISIBLE)).toBe(-300);
  });
});
