import { describe, expect, it } from "vitest";
import { settingsSections } from "./sections";
import { COMPANY_GROUPS, OWN_GROUPS } from "./settings-groups";

const entries = [...OWN_GROUPS, ...COMPANY_GROUPS].flatMap((group) => group.entries);

describe("Gruppen der Einstellungen", () => {
  it("enthalten jeden Bereich genau einmal", () => {
    expect(entries.map((entry) => entry.id).sort()).toEqual([...settingsSections].sort());
  });

  it("bleiben kurz: höchstens acht Einträge", () => {
    for (const { label, entries } of [...OWN_GROUPS, ...COMPANY_GROUPS])
      expect(entries.length, label()).toBeLessThanOrEqual(8);
  });
});
