/**
 * Die Pflicht zur zweiten Stufe über der Mitarbeiterliste: der Stand mit Stichtag, und der Dialog, der
 * vor dem Einschalten sagt, wen es trifft und was es nicht erfasst (server/second-step-duty/company.ts).
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ShieldCheck } from "lucide-react";
import { type FormEvent, useState } from "react";
import { type Employee, send } from "@/company-core/api";
import { Button } from "@/components/ui/button";
import { DateInput } from "@/components/ui/date-input";
import { Dialog, DialogActions } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Problem } from "@/components/ui/problem";
import { useToast } from "@/components/ui/toast";
import { dutyDay } from "@/features/second-step-status/status";
import { addDays, dateKey, fromLocal } from "@/lib/jscalendar";
import { m } from "@/paraglide/messages";
import { ConfirmButton } from "./fields";
import { secondStepOf } from "./second-step";
import type { SsoView } from "./sso-api";

type Duty = {
  from: string | null;
  /** Ob diese Sitzung selbst mit zweiter Stufe angemeldet ist. */
  proven: boolean;
  /** Ein fremdes Verzeichnis prüft die Passwörter. */
  external: boolean;
  agents: number;
  appPasswords: number;
};
type Domains = SsoView["domains"] | undefined;

const KEY = ["company", "second-step"];
/** Zwei Wochen, damit auch jemand im Urlaub den Hinweis noch sieht. */
const DEFAULT_DAYS = 14;
const NAMES_SHOWN = 5;

const useSaveDuty = (onSuccess: () => void) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (from: string | null) => send("PUT", "/second-step", { from }),
    onSuccess,
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: KEY }),
        queryClient.invalidateQueries({ queryKey: ["second-step"] }),
      ]),
  });
};

/** „Anna Weber, Max Becker und 3 weitere“ */
export const namesText = (names: string[]): string => {
  const more = names.length - NAMES_SHOWN;
  const shown = names.slice(0, NAMES_SHOWN).join(", ");
  return more > 0 ? m.company_duty_names_more({ names: shown, count: more }) : shown;
};

/** Was der Dialog vor dem Einschalten sagt, je Zeile. */
const effectsOf = (duty: Duty, without: string[]): string[] => [
  without.length
    ? m.company_duty_people({ count: without.length, names: namesText(without) })
    : m.company_duty_people_none(),
  m.company_duty_again(),
  ...(duty.agents ? [m.company_duty_agents({ count: duty.agents })] : []),
  ...(duty.appPasswords ? [m.company_duty_app_passwords({ count: duty.appPasswords })] : []),
  m.company_duty_mail_programs(),
  m.company_duty_passkey_only(),
];

const DutyDialog = ({
  duty,
  without,
  onClose,
}: {
  duty: Duty;
  without: string[];
  onClose: () => void;
}) => {
  const toast = useToast();
  const tomorrow = addDays(dateKey(new Date()), 1);
  const [day, setDay] = useState(() => {
    const current = duty.from ? dateKey(new Date(duty.from)) : "";
    return current >= tomorrow ? current : addDays(dateKey(new Date()), DEFAULT_DAYS);
  });
  const save = useSaveDuty(() => {
    toast.show(m.company_duty_saved({ date: dutyDay(fromLocal(`${day}T00:00:00`).toISOString()) }));
    onClose();
  });
  const obstacle = duty.external
    ? m.company_duty_external()
    : duty.proven
      ? null
      : m.company_duty_unproven();
  const submit = (event: FormEvent) => {
    event.preventDefault();
    save.mutate(fromLocal(`${day}T00:00:00`).toISOString());
  };
  return (
    <Dialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={m.company_duty_title()}
      description={m.company_duty_description()}
    >
      <form onSubmit={submit} className="flex flex-col gap-4">
        {obstacle ? (
          <p className="m-0 rounded-[10px] border border-noteborder bg-note px-3 py-2 text-[13px]">
            {obstacle}{" "}
            {duty.external ? null : (
              <Link
                to="/second-step"
                search={{ redirect: "/settings?section=employees" }}
                className="font-medium text-fg underline underline-offset-2"
              >
                {m.company_duty_unproven_link()}
              </Link>
            )}
          </p>
        ) : null}
        <Field label={m.company_duty_date()} hint={m.company_duty_date_hint()}>
          <DateInput
            value={day}
            onChange={setDay}
            min={tomorrow}
            required
            disabled={obstacle !== null}
          />
        </Field>
        <div className="flex flex-col gap-2">
          <h3 className="m-0 text-[14px] font-medium">{m.company_duty_effects()}</h3>
          <ul className="m-0 flex list-disc flex-col gap-2 pl-5 text-[13px]">
            {effectsOf(duty, without).map((text) => (
              <li key={text}>{text}</li>
            ))}
          </ul>
        </div>
        <Problem text={save.error?.message ?? null} />
        <DialogActions>
          <Button variant="ghost" onClick={onClose}>
            {m.contacts_cancel()}
          </Button>
          <Button
            type="submit"
            variant="primary"
            disabled={save.isPending || obstacle !== null || !day}
          >
            {m.company_duty_submit()}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
};

const stateText = ({ from }: Duty): string => {
  if (!from) return m.company_duty_off();
  const date = dutyDay(from);
  return Date.parse(from) <= Date.now()
    ? m.company_duty_since({ date })
    : m.company_duty_from({ date });
};

export const SecondStepDuty = ({
  employees,
  domains,
}: {
  employees: Employee[];
  domains: Domains;
}) => {
  const toast = useToast();
  const { data: duty } = useQuery({
    queryKey: KEY,
    queryFn: () => send<Duty>("GET", "/second-step"),
    retry: false,
  });
  const [open, setOpen] = useState(false);
  const off = useSaveDuty(() => toast.show(m.company_duty_turned_off()));
  // Ohne `domains` ist offen, wer sich über das Firmenkonto anmeldet.
  if (!duty || !domains) return null;
  const without = employees
    .filter((employee) => employee.active && secondStepOf(employee, domains) === "none")
    .map(({ fullName, email }) => fullName || email);
  return (
    <section
      aria-label={m.company_duty()}
      className="flex flex-col items-start gap-3 rounded-xl border border-border p-4 md:flex-row md:items-center"
    >
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-[14px] font-medium">{m.company_duty()}</span>
        <span className="text-[13px] text-muted">{stateText(duty)}</span>
      </span>
      <span className="flex flex-wrap gap-2">
        {duty.from ? (
          <ConfirmButton
            label={m.company_duty_turn_off()}
            question={m.company_duty_turn_off_question()}
            disabled={off.isPending}
            onConfirm={() =>
              off.mutate(null, {
                onError: (error) => toast.show(m.common_error({ message: error.message }), "error"),
              })
            }
          />
        ) : null}
        <Button onClick={() => setOpen(true)}>
          <ShieldCheck size={16} /> {duty.from ? m.company_duty_change() : m.company_duty_turn_on()}
        </Button>
      </span>
      {open ? <DutyDialog duty={duty} without={without} onClose={() => setOpen(false)} /> : null}
    </section>
  );
};
