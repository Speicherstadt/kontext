/** Der Stand der zweiten Stufe je Person (Code, Passkey, Firmenkonto) und wie viele sie haben. */
import type { Employee } from "@/company-core/api";
import { managedBy, type SsoView } from "./sso-api";

type Domains = SsoView["domains"] | undefined;

/** „company“: Die Anmeldung läuft über den Anbieter; ob er eine zweite Stufe verlangt, weiß Kontext nicht. */
export type SecondStepState = Employee["secondStep"] | "company";

/** null, solange `domains` fehlt und jemand ohne Code und Passkey auch das Firmenkonto haben könnte. */
export const secondStepOf = (
  { email, secondStep }: Pick<Employee, "email" | "secondStep">,
  domains: Domains,
): SecondStepState | null => {
  if (managedBy(email, domains ?? []).sso) return "company";
  return secondStep === "none" && !domains ? null : secondStep;
};

/** Zählt nur, wer sich anmelden kann, und das Firmenkonto für sich; null, solange `domains` fehlt. */
export const secondStepSummary = (employees: Employee[], domains: Domains) => {
  if (!domains) return null;
  const states = employees
    .filter((employee) => employee.active)
    .map((employee) => secondStepOf(employee, domains));
  const own = states.filter((state) => state !== "company");
  return {
    done: own.filter((state) => state !== "none").length,
    total: own.length,
    company: states.length - own.length,
  };
};
