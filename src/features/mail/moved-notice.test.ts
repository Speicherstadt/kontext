import { describe, expect, it } from "vitest";
import { movedNotice } from "./moved-notice";

describe("movedNotice", () => {
  it("nennt im selben Postfach nur den Ordner", () => {
    expect(movedNotice("Erledigt", null)).toBe("Nach „Erledigt“ verschoben");
  });

  it("nennt bei einem anderen Postfach auch dieses", () => {
    expect(movedNotice("Erledigt", "info@weber-haustechnik.test")).toBe(
      "Nach „Erledigt“ in info@weber-haustechnik.test verschoben",
    );
  });
});
