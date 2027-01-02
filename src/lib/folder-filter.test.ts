import { describe, expect, it } from "vitest";
import { filterFolders } from "./folder-filter";

const entries = [
  { name: "Alle Posteingänge" },
  { name: "Posteingang" },
  { name: "Hoffmann", place: "Kunden" },
  { name: "Kunden" },
  { name: "Posteingang", place: "info@weber.test" },
  { name: "Entwürfe" },
];
const names = (text: string) =>
  filterFolders(entries, text).map(({ name, place }) => (place ? `${name} (${place})` : name));

describe("filterFolders", () => {
  it("findet Teile des Namens in jeder Schreibung, in der Reihenfolge der Seitenleiste", () => {
    expect(names("POSTEING")).toEqual([
      "Alle Posteingänge",
      "Posteingang",
      "Posteingang (info@weber.test)",
    ]);
    expect(names("WÜRF")).toEqual(["Entwürfe"]);
  });

  it("findet auch den Ort, stellt aber Treffer im Namen voran", () => {
    expect(names("kunden")).toEqual(["Kunden", "Hoffmann (Kunden)"]);
  });

  it("verlangt jedes Wort, verteilt auf Name und Ort", () => {
    expect(names("info posteingang")).toEqual(["Posteingang (info@weber.test)"]);
    expect(names("posteingang rechnung")).toEqual([]);
  });

  it("achtet nicht auf Leerzeichen am Rand", () => {
    expect(names("  entwürfe ")).toEqual(["Entwürfe"]);
  });
});
