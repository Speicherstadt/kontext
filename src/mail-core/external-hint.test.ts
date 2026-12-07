import { describe, expect, it } from "vitest";
import { shieldedDomains } from "./external-hint";

describe("shieldedDomains", () => {
  it("shields own and partner domains, also while the hint „Extern“ is off", () => {
    const hint = { enabled: false, domains: ["weber-haustechnik.test"], partners: ["keller.de"] };
    expect(shieldedDomains(hint, ["weber-haustechnik.test", "weber-solar.test"])).toEqual([
      "weber-haustechnik.test",
      "weber-solar.test",
      "keller.de",
    ]);
  });

  it("shields the mailboxes' domains without a Firmenverwaltung", () => {
    expect(shieldedDomains(null, ["weber-haustechnik.test"])).toEqual(["weber-haustechnik.test"]);
  });
});
