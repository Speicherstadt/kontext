/**
 * Zweite Stufe zurücksetzen, etwa nach einem verlorenen Handy. Was hier als Folge steht, ist am echten
 * Stalwart geprüft (e2e/second-step.spec.ts); docs/company-second-step.md nennt die Einzelheiten.
 */
import { useState } from "react";
import { useAuth } from "@/auth/auth";
import { type Employee, resetTwoFactor } from "@/company-core/api";
import { useCompanyChange } from "@/company-core/queries";
import { Button } from "@/components/ui/button";
import { Dialog, DialogActions } from "@/components/ui/dialog";
import { Problem } from "@/components/ui/problem";
import { useToast } from "@/components/ui/toast";
import { m } from "@/paraglide/messages";

const REMOVES: Record<Employee["secondStep"], () => string | null> = {
  // Nach einem Teilerfolg: Entfernt ist schon alles, offen ist nur das Abmelden.
  none: () => null,
  code: m.company_second_step_removes_code,
  passkey: m.company_second_step_removes_passkey,
  both: m.company_second_step_removes_both,
};

const consequences = ({ secondStep, active, fullName: name }: Employee, self: boolean) =>
  [
    [
      REMOVES[secondStep](),
      active
        ? m.company_second_step_password_enough({ name })
        : m.company_second_step_stays_locked({ name }),
    ]
      .filter(Boolean)
      .join(" "),
    self ? m.company_second_step_self() : m.company_second_step_signs_out({ name }),
    m.company_second_step_agents(),
    active ? m.company_second_step_mail_programs() : null,
    self ? m.company_second_step_password_own() : m.company_second_step_password_too(),
  ].filter((text) => text !== null);

export const SecondStepDialog = ({
  employee,
  self,
  onClose,
}: {
  employee: Employee;
  self: boolean;
  onClose: () => void;
}) => {
  const toast = useToast();
  const { logout } = useAuth();
  const name = employee.fullName;
  const [problem, setProblem] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const reset = useCompanyChange(() => resetTwoFactor(employee.id));

  /** Beim eigenen Konto endet auch diese Sitzung: nichts neu laden, sondern zur Anmeldung. */
  const run = async () => {
    if (self) {
      await resetTwoFactor(employee.id);
      await logout();
      return;
    }
    await reset.mutateAsync(undefined);
    toast.show(m.company_second_step_reset_done({ name }));
    onClose();
  };

  const submit = async () => {
    setProblem(null);
    setRunning(true);
    await run().catch((error: Error) => setProblem(error.message));
    setRunning(false);
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={m.company_second_step_reset_title({ name })}
      description={employee.email}
    >
      <ul className="m-0 flex list-disc flex-col gap-2 pl-5 text-[14px]">
        {consequences(employee, self).map((text) => (
          <li key={text}>{text}</li>
        ))}
      </ul>
      <Problem text={problem} />
      <DialogActions>
        <Button variant="ghost" onClick={onClose}>
          {m.common_cancel()}
        </Button>
        <Button variant="danger" disabled={running} onClick={() => void submit()}>
          {m.company_second_step_reset_run()}
        </Button>
      </DialogActions>
    </Dialog>
  );
};
