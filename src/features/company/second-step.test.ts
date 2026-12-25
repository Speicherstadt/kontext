import { describe, expect, it } from "vitest";
import type { Employee } from "@/company-core/api";
import { secondStepOf, secondStepSummary } from "./second-step";

const person = (email: string, secondStep: Employee["secondStep"], active = true) =>
  ({ email, secondStep, active }) as Employee;

const DOMAINS = [
  { id: "a", name: "firma.de", sso: false, otherDirectory: false, scim: true },
  { id: "b", name: "Werk.de", sso: true, otherDirectory: false, scim: false },
];
const PEOPLE = [
  person("anna@firma.de", "code"),
  person("bert@firma.de", "both"),
  person("cora@firma.de", "none"),
  person("dora@firma.de", "passkey", false),
  person("emil@werk.de", "none"),
];

describe("Zweite Stufe in der Mitarbeiterliste", () => {
  it("steht je Person da, beim Firmenkonto als „über Firmenkonto“", () => {
    expect(PEOPLE.map((each) => secondStepOf(each, DOMAINS))).toEqual([
      "code",
      "both",
      "none",
      "passkey",
      "company",
    ]);
  });

  it("zählt, wer sich anmelden kann; Gesperrte nicht, das Firmenkonto für sich", () => {
    expect(secondStepSummary(PEOPLE, DOMAINS)).toEqual({ done: 2, total: 3, company: 1 });
  });

  it("nennt niemanden ohne zweite Stufe, solange SSO noch offen ist", () => {
    expect(PEOPLE.map((each) => secondStepOf(each, undefined))).toEqual([
      "code",
      "both",
      null,
      "passkey",
      null,
    ]);
    expect(secondStepSummary(PEOPLE, undefined)).toBeNull();
  });
});
