import { describe, expect, it } from "vitest";
import { nextExtension } from "./desks";

const desks = (...extensions: string[]) => extensions.map((extension) => ({ extension }));

describe("nextExtension", () => {
  it("beginnt bei 21", () => {
    expect(nextExtension([])).toBe("21");
  });

  it("nimmt die erste freie Nummer ab 21, auch in einer Lücke", () => {
    expect(nextExtension(desks("21", "22", "24"))).toBe("23");
    expect(nextExtension(desks("22", "21", "23"))).toBe("24");
  });

  it("übersieht Nummern unter 21 und andere Schreibweisen", () => {
    expect(nextExtension(desks("20", "5", "021"))).toBe("21");
  });
});
