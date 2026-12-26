import { describe, expect, it } from "vitest";
import { holdsBrowser, pullIntent, pullOffset, refreshesAt } from "./pull";

describe("Ziehen zum Aktualisieren", () => {
  it("erkennt den Zug nach unten erst nach einem Stück Weg", () => {
    expect(pullIntent(0, 5)).toBe("open");
    expect(pullIntent(3, 20)).toBe("pull");
  });

  it("lässt Wischen, Scrollen nach oben und schräge Züge den anderen", () => {
    expect(pullIntent(20, 5)).toBe("other");
    expect(pullIntent(0, -20)).toBe("other");
    expect(pullIntent(20, 18)).toBe("other");
  });

  it("hält den Browser erst nach einem kleinen Ruck auf, aber vor der Entscheidung", () => {
    expect(holdsBrowser(0, 6)).toBe(false);
    expect(holdsBrowser(0, 7)).toBe(true);
    expect(holdsBrowser(9, 8)).toBe(false);
  });

  it("folgt dem Finger mit Widerstand, nie nach oben und nicht beliebig tief", () => {
    expect(pullOffset(12)).toBe(0);
    expect(pullOffset(112)).toBe(50);
    expect(pullOffset(-40)).toBe(0);
    expect(pullOffset(2000)).toBe(96);
  });

  it("lädt erst neu, wenn weit genug gezogen ist", () => {
    expect(refreshesAt(pullOffset(120))).toBe(false);
    expect(refreshesAt(pullOffset(124))).toBe(true);
  });
});
