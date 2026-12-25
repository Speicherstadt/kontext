/** Die zweite Stufe in der Mitarbeiterliste: je Person ein Abzeichen, darüber die Zahl. */
import { ShieldCheck, ShieldOff } from "lucide-react";
import type { Employee } from "@/company-core/api";
import { m } from "@/paraglide/messages";
import { Badge } from "./fields";
import { type SecondStepState, secondStepOf, secondStepSummary } from "./second-step";
import type { SsoView } from "./sso-api";

type Domains = SsoView["domains"] | undefined;

const LABELS: Record<SecondStepState, () => string> = {
  none: m.company_second_step_none,
  code: m.company_second_step_code,
  passkey: m.company_second_step_passkey,
  both: m.company_second_step_both,
  company: m.company_second_step_company,
};

export const SecondStepBadge = ({
  employee,
  domains,
}: {
  employee: Employee;
  domains: Domains;
}) => {
  const state = secondStepOf(employee, domains);
  if (!state) return null;
  const Icon = state === "none" ? ShieldOff : ShieldCheck;
  return (
    <Badge>
      {state === "company" ? null : <Icon size={12} className="mr-1" aria-hidden="true" />}
      {LABELS[state]()}
    </Badge>
  );
};

export const SecondStepSummary = ({
  employees,
  domains,
}: {
  employees: Employee[];
  domains: Domains;
}) => {
  const summary = secondStepSummary(employees, domains);
  if (!summary) return null;
  const { done, total, company } = summary;
  const parts = [
    total ? m.company_second_step_summary({ done, total }) : null,
    company ? m.company_second_step_summary_company({ count: company }) : null,
    employees.some((employee) => !employee.active) ? m.company_second_step_summary_locked() : null,
  ];
  return (
    <p className="m-0 text-[13px]" data-testid="second-step-summary">
      {parts.filter(Boolean).join(" · ")}
    </p>
  );
};
