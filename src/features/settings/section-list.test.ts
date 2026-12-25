import { describe, expect, it } from "vitest";
import { type SettingsFacts, visibleSections } from "./section-list";
import { settingsSections } from "./sections";

const EMPLOYEE: SettingsFacts = { admin: false, external: false, enterprise: false, phone: false };
const ids = (facts: Partial<SettingsFacts>) => {
  const { own, company } = visibleSections({ ...EMPLOYEE, ...facts });
  return { own: own.map(({ id }) => id), company: company.map(({ id }) => id) };
};

describe("visibleSections", () => {
  it("zeigt ohne Recht auf die Firmenverwaltung nichts von ihr", () => {
    expect(ids({}).company).toEqual([]);
    expect(ids({ enterprise: true, phone: true }).company).toEqual([]);
    expect(ids({ admin: true }).company).toContain("employees");
  });

  it("lässt weg, was dieser Server nicht hat", () => {
    expect(ids({}).own).not.toContain("accounts");
    expect(ids({ external: true }).own).toContain("accounts");
    expect(ids({}).own).not.toContain("deleted");
    expect(ids({ enterprise: true }).own).toContain("deleted");
    expect(ids({ admin: true }).company).not.toContain("phone");
    expect(ids({ admin: true }).company).not.toContain("company-sso");
    expect(ids({ admin: true, enterprise: true, phone: true }).company).toEqual(
      expect.arrayContaining(["phone", "company-sso", "company-branding", "company-health"]),
    );
  });

  it("kennt jeden Bereich", () => {
    const all = ids({ admin: true, external: true, enterprise: true, phone: true });
    expect([...all.own, ...all.company].toSorted()).toEqual([...settingsSections].toSorted());
  });
});
