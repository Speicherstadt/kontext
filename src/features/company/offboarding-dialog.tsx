/** Someone leaves: lock, hand the mailbox over, forward and answer new mail. Nothing is deleted. */
import { type ReactNode, useState } from "react";
import { type Company, type Employee, offboard } from "@/company-core/api";
import { useCompanyChange } from "@/company-core/queries";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { useConfirm } from "@/components/ui/confirm";
import { Dialog, DialogActions } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input, Label, Textarea } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { useToast } from "@/components/ui/toast";
import { withDeputy } from "@/lib/vacation";
import { m } from "@/paraglide/messages";

const PersonSelect = ({
  label,
  hint,
  people,
  value,
  onValueChange,
}: {
  label: string;
  hint?: ReactNode;
  people: Employee[];
  value: string;
  onValueChange: (id: string) => void;
}) => (
  <Field label={label} hint={hint}>
    <Select
      value={value}
      onValueChange={onValueChange}
      options={[
        { value: "", label: m.company_nobody() },
        ...people.map((person) => ({
          value: person.id,
          label: person.fullName,
          hint: person.email,
        })),
      ]}
    />
  </Field>
);

export const OffboardingDialog = ({
  company,
  employee,
  onClose,
}: {
  company: Company;
  employee: Employee;
  onClose: () => void;
}) => {
  const toast = useToast();
  const name = employee.fullName;
  const colleagues = company.employees.filter((e) => e.active && e.id !== employee.id);
  const [handoverTo, setHandoverTo] = useState("");
  const [forwardTo, setForwardTo] = useState("");
  const [reply, setReply] = useState(true);
  const [subject, setSubject] = useState<string>(m.company_offboarding_subject({ name }));
  const [text, setText] = useState<string>(m.company_offboarding_text({ name }));
  const [problem, setProblem] = useState<string | null>(null);
  const confirm = useConfirm();
  const run = useCompanyChange(() =>
    offboard(employee.id, {
      handoverTo: handoverTo || null,
      forwardTo: forwardTo || null,
      reply: reply ? { subject: subject.trim(), text: text.trim() } : null,
    }),
  );

  const chooseForward = (id: string) => {
    setForwardTo(id);
    const person = colleagues.find((c) => c.id === id);
    setText((current) =>
      withDeputy(current, person ? { name: person.fullName, email: person.email } : null),
    );
  };

  const submit = async () => {
    const yes = await confirm({
      title: m.company_offboarding_confirm({ name }),
      action: m.company_offboarding_run(),
      destructive: true,
    });
    if (!yes) return;
    setProblem(null);
    try {
      await run.mutateAsync(undefined);
      toast.show(m.company_offboarding_done({ name }));
      onClose();
    } catch (error) {
      setProblem((error as Error).message);
    }
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={m.company_offboarding_title({ name })}
      description={m.company_offboarding_hint()}
    >
      <div className="flex flex-col gap-4">
        <PersonSelect
          label={m.company_handover()}
          hint={m.company_handover_hint()}
          people={colleagues}
          value={handoverTo}
          onValueChange={setHandoverTo}
        />
        <PersonSelect
          label={m.company_forward()}
          people={colleagues}
          value={forwardTo}
          onValueChange={chooseForward}
        />
        <label className="flex pointer-coarse:min-h-11 items-center gap-2.5 text-[14px]">
          <Checkbox checked={reply} onChange={(e) => setReply(e.target.checked)} />
          {m.company_reply_enable()}
        </label>
        {reply ? (
          <>
            <Label>
              {m.mail_subject()}
              <Input value={subject} onChange={(e) => setSubject(e.target.value)} required />
            </Label>
            <Label>
              {m.settings_vacation_message()}
              <Textarea value={text} onChange={(e) => setText(e.target.value)} rows={5} />
            </Label>
          </>
        ) : null}
        <DialogActions problem={problem}>
          <Button variant="danger" disabled={run.isPending} onClick={() => void submit()}>
            {m.company_offboarding_run()}
          </Button>
        </DialogActions>
      </div>
    </Dialog>
  );
};
