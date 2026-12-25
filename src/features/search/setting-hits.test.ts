import { describe, expect, it } from "vitest";
import { visibleSections } from "@/features/settings/section-list";
import { settingHits } from "./setting-hits";

const employee = { admin: false, external: true, enterprise: false, phone: false };
const find = (words: string, facts = employee) => {
  const { own, company } = visibleSections(facts);
  return settingHits([...own, ...company], words).map(({ entry, card }) => [entry.id, card]);
};

describe("settingHits", () => {
  it("findet einen Bereich über seinen Titel", () => {
    expect(find("darstell")).toEqual([["appearance", undefined]]);
  });

  it("findet eine Karte darin und nennt sie", () => {
    expect(find("passkey")).toEqual([["security", "Passkeys"]]);
    expect(find("sprache")).toEqual([["appearance", "Sprache"]]);
  });

  it("findet Bereiche der Firma nur, wer sie sieht", () => {
    expect(find("mitarbeiter")).toEqual([]);
    expect(find("mitarbeiter", { ...employee, admin: true })).toContainEqual([
      "employees",
      undefined,
    ]);
  });
});
