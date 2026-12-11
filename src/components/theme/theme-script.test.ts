/**
 * public/theme.js setzt die Klasse vor dem ersten Bild, ohne Build; hier läuft die Datei so, wie
 * der Browser sie lädt.
 */
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";

const source = readFileSync("public/theme.js", "utf8");

const run = (stored: () => string | null, systemDark: boolean) => {
  document.documentElement.className = "";
  vi.stubGlobal("localStorage", { getItem: stored });
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query === "(prefers-color-scheme: dark)" && systemDark,
  }));
  new Function(source)();
  return document.documentElement.className;
};

afterEach(() => vi.unstubAllGlobals());

describe("public/theme.js", () => {
  it("follows the stored choice over the device", () => {
    expect(run(() => "dark", false)).toBe("dark");
    expect(run(() => "light", true)).toBe("light");
  });

  it("lets the device decide without a choice", () => {
    expect(run(() => null, true)).toBe("dark");
    expect(run(() => null, false)).toBe("light");
  });

  it("lets the device decide when storage is refused", () => {
    const refused = () => {
      throw new DOMException("refused", "SecurityError");
    };
    expect(run(refused, true)).toBe("dark");
    expect(run(refused, false)).toBe("light");
  });
});
