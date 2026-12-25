import { beforeEach, describe, expect, it } from "vitest";
import { openWith } from "./open-with";

beforeEach(() => localStorage.clear());

describe("Kontext öffnen mit", () => {
  it("öffnet die Startseite, solange nichts gewählt ist", () => {
    expect(openWith.read()).toBe("/start");
  });
  it("behält die Wahl auf diesem Gerät und fällt bei Unbekanntem auf die Startseite", () => {
    openWith.set("/mail");
    expect(openWith.read()).toBe("/mail");
    localStorage.setItem("kontext.openwith", "https://example.com");
    expect(openWith.read()).toBe("/start");
  });
});
