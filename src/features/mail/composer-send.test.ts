import { describe, expect, it } from "vitest";
import { followUpRefused } from "./composer-send";

const at = (iso: string) => new Date(iso);

describe("followUpRefused", () => {
  it("ohne Erinnerung gibt es nichts abzulehnen", () => {
    expect(followUpRefused(null, { externalId: "gmx", groupViaOwn: true })).toBeNull();
  });

  it("über ein weiteres Postfach und mit Gruppen-Adresse über das eigene Konto nicht", () => {
    const followUp = at("2026-12-22T08:00:00Z");
    expect(followUpRefused(followUp, { externalId: "gmx" })).toContain("weiteres Postfach");
    expect(followUpRefused(followUp, { externalId: null, groupViaOwn: true })).toContain(
      "geteilten Postfachs",
    );
  });

  it("nicht vor dem geplanten Senden, danach schon", () => {
    const later = at("2026-12-21T08:00:00Z");
    expect(followUpRefused(at("2026-12-21T07:00:00Z"), { externalId: null, later })).toContain(
      "vor",
    );
    expect(followUpRefused(at("2026-12-22T08:00:00Z"), { externalId: null, later })).toBeNull();
    expect(followUpRefused(at("2026-12-22T08:00:00Z"), { externalId: null })).toBeNull();
  });
});
