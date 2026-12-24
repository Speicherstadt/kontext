/**
 * Who may see or change an address book or a calendar: one row per colleague with
 * "Kein Zugriff", "Lesen" or "Bearbeiten" (for calendars also "Nur Verfügbarkeit"). Shared
 * mailboxes are left out; their members already see what belongs to them. A calendar also gets a
 * row for all colleagues at once and whether its events count as busy.
 */
import { Users } from "lucide-react";
import { type FormEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogActions } from "@/components/ui/dialog";
import { CheckboxField, useHint } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import { useColleagues } from "@/directory/queries";
import { ColleagueAvatar } from "@/features/photos/colleague-avatar";
import { principalName } from "@/jmap/principals";
import {
  ACCESS,
  type Access,
  accessOf,
  everyoneAccess,
  nextShareWith,
  type ShareKind,
  type ShareWith,
  withEveryone,
} from "@/lib/sharing";
import { m } from "@/paraglide/messages";

const LABELS: Record<Access, () => string> = {
  none: m.sharing_none,
  availability: m.sharing_availability,
  read: m.sharing_read,
  edit: m.sharing_edit,
};

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** What is shared, e.g. the address book's name. */
  title: string;
  kind: ShareKind;
  /** What "Lesen" and "Bearbeiten" mean for this kind. */
  hint: string;
  shareWith: ShareWith | null | undefined;
  /** Calendars: whether their events count as busy for colleagues planning a meeting. */
  includeInAvailability?: boolean;
  onSave: (next: ShareWith, options: { includeInAvailability: boolean }) => Promise<void>;
};

export const ShareDialog = ({
  open,
  onOpenChange,
  title,
  kind,
  hint,
  shareWith,
  includeInAvailability = true,
  onSave,
}: Props) => {
  const { colleagues: people, isPending } = useColleagues();
  const everyoneHint = useHint(m.sharing_everyone_hint());
  const [changes, setChanges] = useState<Record<string, Access>>({});
  const [everyone, setEveryone] = useState<"none" | "availability" | null>(null);
  const [included, setIncluded] = useState(includeInAvailability);
  const isCalendar = kind === "calendar";
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const ids = people.map((p) => p.id);
  const base = everyone ? withEveryone(shareWith, ids, everyone) : shareWith;
  const everyoneValue = everyoneAccess(nextShareWith(base, changes, kind), ids);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setProblem(null);
    try {
      await onSave(nextShareWith(base, changes, kind), { includeInAvailability: included });
      setChanges({});
      setEveryone(null);
      onOpenChange(false);
    } catch (error) {
      setProblem((error as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={m.sharing_title({ name: title })}
      description={hint}
    >
      <form onSubmit={submit} className="flex flex-col gap-4">
        {isPending ? <p className="m-0 text-[14px] text-muted">{m.common_loading()}</p> : null}
        {isCalendar && people.length ? (
          <div className="flex items-center gap-3 rounded-[10px] border border-border bg-side p-3">
            <Users size={20} className="shrink-0 text-muted" aria-hidden="true" />
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="font-medium">{m.sharing_everyone()}</span>
              {everyoneHint.hint}
            </span>
            <Select
              aria-label={m.sharing_everyone()}
              aria-describedby={everyoneHint.describedBy}
              value={everyoneValue}
              onValueChange={(choice) => {
                setEveryone(choice);
                setChanges({});
              }}
              options={[
                { value: "availability", label: m.sharing_availability() },
                { value: "none", label: m.sharing_none() },
              ]}
              className="w-[160px] shrink-0"
            />
          </div>
        ) : null}
        <ul aria-label={m.sharing_people()} className="m-0 flex list-none flex-col gap-1 p-0">
          {people.map((person) => {
            const value = changes[person.id] ?? accessOf(base?.[person.id]);
            return (
              <li key={person.id} className="flex items-center gap-3 py-1">
                <ColleagueAvatar id={person.id} name={principalName(person)} size={32} />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate font-medium">{principalName(person)}</span>
                  <span className="truncate text-[12px] text-muted">{person.email}</span>
                </span>
                <Select
                  aria-label={principalName(person)}
                  value={value}
                  onValueChange={(access) =>
                    setChanges((current) => ({ ...current, [person.id]: access }))
                  }
                  options={ACCESS[kind].map((access) => ({
                    value: access,
                    label: LABELS[access](),
                  }))}
                  className="w-[160px] shrink-0"
                />
              </li>
            );
          })}
        </ul>
        {isCalendar ? (
          <CheckboxField
            checked={included}
            onChange={(e) => setIncluded(e.target.checked)}
            label={m.sharing_include_availability()}
            hint={m.sharing_include_availability_hint()}
            className="border-t border-border pt-3"
          />
        ) : null}
        {problem ? (
          <p role="alert" className="m-0 text-[13px] text-danger">
            {problem}
          </p>
        ) : null}
        <DialogActions>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            {m.contacts_cancel()}
          </Button>
          <Button type="submit" variant="primary" disabled={saving}>
            {m.contacts_save()}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
};
