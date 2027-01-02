/** Creating a person, and changing one: name, addresses, mailboxes, rights, password, access. */
import { Link } from "@tanstack/react-router";
import { ListFilter } from "lucide-react";
import { type FormEvent, useState } from "react";
import {
  type Company,
  createEmployee,
  type Employee,
  resetPassword,
  updateEmployee,
} from "@/company-core/api";
import { useStalwartEdition } from "@/company-core/edition";
import { useCompanyChange } from "@/company-core/queries";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogActions } from "@/components/ui/dialog";
import { useHint } from "@/components/ui/field";
import { Input, Label } from "@/components/ui/input";
import { Problem } from "@/components/ui/problem";
import { useToast } from "@/components/ui/toast";
import { DeletedItemsButton } from "@/features/deleted-items/deleted-items-admin";
import { formatSize } from "@/lib/format";
import { m } from "@/paraglide/messages";
import {
  AddressInput,
  AliasesField,
  addressFor,
  CheckList,
  ConfirmButton,
  PasswordNotice,
} from "./fields";
import { type Managed, useManagedBy } from "./sso-api";

/** What the person's dialog opens in its place. */
export type EmployeeSubDialog =
  "vacation" | "rules" | "offboarding" | "deleted" | "delete" | "second-step";

const mailboxOptions = (company: Company) =>
  company.mailboxes.map((mailbox) => ({
    id: mailbox.id,
    label: mailbox.email,
    detail: mailbox.description,
  }));

const AdminCheckbox = ({
  checked,
  onChange,
  disabled,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
}) => {
  const { describedBy, hint } = useHint(disabled ? m.company_admin_self() : undefined);
  return (
    <div className="flex flex-col gap-1">
      <label className="flex pointer-coarse:min-h-11 min-h-9 items-center gap-2.5 text-[14px]">
        <Checkbox
          checked={checked}
          disabled={disabled}
          onChange={(e) => onChange(e.target.checked)}
          aria-describedby={describedBy}
        />
        {m.company_admin_label()}
      </label>
      {hint}
    </div>
  );
};

export const NewEmployeeDialog = ({
  company,
  onClose,
}: {
  company: Company;
  onClose: () => void;
}) => {
  const [fullName, setFullName] = useState("");
  const [local, setLocal] = useState("");
  const [domainId, setDomainId] = useState(company.domains[0]?.id ?? "");
  const [mailboxIds, setMailboxIds] = useState<string[]>([]);
  const [admin, setAdmin] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [password, setPassword] = useState<string | null>(null);
  const create = useCompanyChange(createEmployee);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setProblem(null);
    try {
      const email = addressFor(local, domainId, company.domains);
      const result = await create.mutateAsync({ email, fullName, admin, mailboxIds });
      setPassword(result.password);
    } catch (error) {
      setProblem((error as Error).message);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()} title={m.company_employee_new()}>
      {password ? (
        <>
          <p className="m-0 text-[14px]">{m.company_created({ name: fullName })}</p>
          <PasswordNotice name={fullName} password={password} />
          <DialogActions>
            <Button variant="primary" onClick={onClose}>
              {m.company_done()}
            </Button>
          </DialogActions>
        </>
      ) : (
        <form onSubmit={submit} className="flex flex-col gap-4">
          <Label>
            {m.company_name()}
            <Input
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              required
              autoComplete="off"
            />
          </Label>
          <AddressInput
            local={local}
            domainId={domainId}
            domains={company.domains}
            onChange={(nextLocal, nextDomain) => {
              setLocal(nextLocal);
              setDomainId(nextDomain);
            }}
          />
          <CheckList
            legend={m.company_member_of()}
            options={mailboxOptions(company)}
            selected={mailboxIds}
            onChange={setMailboxIds}
          />
          <AdminCheckbox checked={admin} onChange={setAdmin} />
          <DialogActions problem={problem}>
            <Button type="submit" variant="primary" disabled={create.isPending}>
              {m.company_create()}
            </Button>
          </DialogActions>
        </form>
      )}
    </Dialog>
  );
};

/**
 * What the identity provider owns (Stalwart Enterprise): over SCIM the name, the addresses and
 * whether the person may sign in, which its next sync would set back; with the company account a
 * password, which Stalwart no longer takes for that domain (server/company/sso.ts).
 */
const ManagedNotice = ({ managed }: { managed: Managed }) =>
  managed.scim || managed.sso ? (
    <p className="m-0 rounded-lg border border-border bg-subtle px-3 py-2 text-[13px] text-muted">
      {managed.scim ? m.company_employee_scim_hint() : m.company_employee_sso_hint()}
    </p>
  ) : null;

/** Statt „Passwort zurücksetzen“ beim eigenen Konto: Das meldete ab, bevor das neue zu sehen ist. */
const OwnPassword = () => (
  <div className="flex flex-col gap-2 text-[13px]">
    <p className="m-0 text-muted">{m.company_password_own()}</p>
    <Button asChild className="self-start">
      <Link to="/settings" search={{ section: "security" }}>
        {m.settings_password_change()}
      </Link>
    </Button>
  </div>
);

export const EmployeeDialog = ({
  company,
  employee,
  onClose,
  onOpen,
}: {
  company: Company;
  employee: Employee;
  onClose: () => void;
  /** Opens the out-of-office reply, the rules, the leaving or deleting instead of this dialog. */
  onOpen: (dialog: EmployeeSubDialog) => void;
}) => {
  const toast = useToast();
  const self = employee.id === company.selfId;
  // Deleting is offered with Stalwart Enterprise only, where it can be undone (deleted-accounts.ts).
  const enterprise = useStalwartEdition() === "enterprise";
  const deletable = !self && enterprise;
  const [fullName, setFullName] = useState(employee.fullName);
  const [aliases, setAliases] = useState(employee.aliases);
  const [mailboxIds, setMailboxIds] = useState(employee.mailboxIds);
  const [admin, setAdmin] = useState(employee.admin);
  const [problem, setProblem] = useState<string | null>(null);
  const [password, setPassword] = useState<string | null>(null);
  const save = useCompanyChange((change: Parameters<typeof updateEmployee>[1]) =>
    updateEmployee(employee.id, change),
  );
  const reset = useCompanyChange(() => resetPassword(employee.id));
  const name = employee.fullName;
  const managed = useManagedBy(employee.email);

  const run = async (action: () => Promise<unknown>, done?: string) => {
    setProblem(null);
    try {
      await action();
      if (done) toast.show(done);
    } catch (error) {
      setProblem((error as Error).message);
    }
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => {
      await save.mutateAsync({ fullName, aliases, mailboxIds, admin });
      onClose();
    }, m.company_saved());
  };

  const busy = save.isPending || reset.isPending;
  const domain = company.domains[0]?.name ?? "";

  return (
    <Dialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={m.company_employee_edit()}
      description={employee.email}
    >
      <form onSubmit={submit} className="flex flex-col gap-4">
        <ManagedNotice managed={managed} />
        <Label>
          {m.company_name()}
          <Input
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            required
            disabled={managed.scim}
          />
        </Label>
        {managed.scim ? (
          aliases.length ? (
            <p className="m-0 text-[13px] text-muted">{aliases.join(", ")}</p>
          ) : null
        ) : (
          <AliasesField aliases={aliases} domain={domain} onChange={setAliases} />
        )}
        <CheckList
          legend={m.company_member_of()}
          options={mailboxOptions(company)}
          selected={mailboxIds}
          onChange={setMailboxIds}
        />
        <AdminCheckbox checked={admin} onChange={setAdmin} disabled={self} />
        <Problem text={problem} />
        <Button type="submit" variant="primary" className="self-end" disabled={busy}>
          {m.company_save()}
        </Button>
      </form>

      <section className="flex flex-col gap-3 border-t border-border pt-4">
        <h3 className="m-0 text-[14px] font-medium">{m.company_access()}</h3>
        <p className="m-0 text-[13px] text-muted">
          {employee.quotaBytes
            ? m.company_storage_of({
                used: formatSize(employee.usedBytes),
                limit: formatSize(employee.quotaBytes),
              })
            : m.company_storage({ used: formatSize(employee.usedBytes) })}
        </p>
        {self && !managed.sso ? <OwnPassword /> : null}
        {password ? <PasswordNotice name={name} password={password} /> : null}
        <div className="flex flex-wrap items-start gap-2">
          <Button disabled={busy} onClick={() => onOpen("vacation")}>
            {m.company_vacation()}
          </Button>
          <Button disabled={busy} onClick={() => onOpen("rules")}>
            <ListFilter size={16} /> {m.rules_open()}
          </Button>
          <DeletedItemsButton
            label={m.deleted_of({ name: employee.fullName })}
            onOpen={() => onOpen("deleted")}
          />
          {self ? null : (
            <Button variant="danger" disabled={busy} onClick={() => onOpen("offboarding")}>
              {m.company_offboarding()}
            </Button>
          )}
          {self || managed.sso ? null : (
            <ConfirmButton
              label={m.company_password_reset()}
              question={m.company_password_reset_confirm({ name })}
              disabled={busy}
              onConfirm={() =>
                void run(async () => setPassword((await reset.mutateAsync(undefined)).password))
              }
            />
          )}
          {employee.secondStep !== "none" && !managed.sso ? (
            <Button disabled={busy} onClick={() => onOpen("second-step")}>
              {m.company_second_step_reset()}
            </Button>
          ) : null}
          {self || managed.scim ? null : employee.active ? (
            <ConfirmButton
              danger
              label={m.company_deactivate()}
              question={m.company_deactivate_confirm({ name })}
              disabled={busy}
              onConfirm={() =>
                void run(async () => {
                  await save.mutateAsync({ active: false });
                  onClose();
                }, m.company_deactivated({ name }))
              }
            />
          ) : (
            <Button
              className="self-start"
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  await save.mutateAsync({ active: true });
                  onClose();
                }, m.company_activated({ name }))
              }
            >
              {m.company_activate()}
            </Button>
          )}
          {deletable ? (
            <Button variant="danger" disabled={busy} onClick={() => onOpen("delete")}>
              {m.company_delete()}
            </Button>
          ) : null}
        </div>
      </section>
    </Dialog>
  );
};
