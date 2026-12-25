/**
 * Mails in a shared mailbox given to a person and marked done: the toolbar menu, the chip in the
 * list and over the mail, and the names behind the principal ids (src/lib/assignment.ts).
 */
import { CircleCheck, UserCheck } from "lucide-react";
import { usePersonalAccountId } from "@/account/queries";
import {
  MenuCheckboxItem,
  MenuContent,
  MenuLabel,
  MenuRadioGroup,
  MenuRadioItem,
  MenuRoot,
  MenuSeparator,
  MenuTrigger,
} from "@/components/ui/menu";
import { useToast } from "@/components/ui/toast";
import { usePrincipals } from "@/directory/queries";
import { principalName } from "@/jmap/principals";
import type { EmailSummary } from "@/jmap/types";
import { type Assignment, assignablePeople, assignmentOf, isMine } from "@/lib/assignment";
import { cn } from "@/lib/cn";
import { useEmailActions } from "@/mail-core/actions";
import { ToolbarButton } from "@/mail-core/toolbar-button";
import { m } from "@/paraglide/messages";
import { useMailboxMembers } from "../company/mailbox-members";

/** The people of the company by principal id, the own one first. */
export const usePeople = () => {
  const me = usePersonalAccountId();
  const { data = [] } = usePrincipals();
  const people = data
    .filter((principal) => principal.type === "individual")
    .map((principal) => ({ id: principal.id, name: principalName(principal) }))
    .sort((a, b) => (a.id === me ? -1 : b.id === me ? 1 : a.name.localeCompare(b.name, "de")));
  const nameOf = (id: string) => people.find((person) => person.id === id)?.name ?? "";
  return { me, people, nameOf };
};

// Radix gives the choice back as a string; no principal id is "-".
const NOBODY = "-";

export const AssignMenu = ({ accountId, email }: { accountId: string; email: EmailSummary }) => {
  const actions = useEmailActions(accountId);
  const toast = useToast();
  const { me, people } = usePeople();
  const current = assignmentOf(email);
  const offered = assignablePeople(people, useMailboxMembers(accountId), current.assignee);

  const save = async (next: Assignment) => {
    try {
      await actions.assign(email.id, next);
    } catch (error) {
      toast.show(m.common_error({ message: (error as Error).message }), "error");
    }
  };

  return (
    <MenuRoot>
      <MenuTrigger asChild>
        <ToolbarButton label={m.mail_assign()} icon={<UserCheck size={16} />} />
      </MenuTrigger>
      <MenuContent align="start">
        <MenuLabel>{m.mail_assign()}</MenuLabel>
        <MenuRadioGroup
          value={current.assignee ?? NOBODY}
          onValueChange={(id) => void save({ ...current, assignee: id === NOBODY ? null : id })}
        >
          {offered.map((person) => (
            <MenuRadioItem key={person.id} value={person.id}>
              {person.id === me ? m.mail_assign_me() : person.name}
            </MenuRadioItem>
          ))}
          <MenuRadioItem value={NOBODY}>{m.mail_assign_nobody()}</MenuRadioItem>
        </MenuRadioGroup>
        <MenuSeparator />
        <MenuCheckboxItem
          checked={current.done}
          onCheckedChange={(done) => void save({ ...current, done })}
        >
          {m.mail_assign_done()}
        </MenuCheckboxItem>
      </MenuContent>
    </MenuRoot>
  );
};

/** Kräftig nur, was auf mich wartet; was Kollegen haben oder erledigt ist, bleibt ruhig. */
const chipColors = (mine: boolean) => (mine ? "bg-mine-fill text-white" : "bg-subtle text-muted");

const assignmentLabel = ({ done }: Assignment, name: string) => {
  if (!done) return name ? m.mail_assigned_to({ name }) : m.mail_assigned();
  return name ? m.mail_assigned_done_by({ name }) : m.mail_assigned_done();
};

/**
 * "Zugewiesen an Anna" or "Erledigt · Anna" over the open mail. In the list (`compact`), behind the
 * sender, only the first name or "Erledigt"; a screen reader reads the whole.
 */
export const AssignmentChip = ({
  email,
  compact = false,
}: {
  email: Pick<EmailSummary, "metadata">;
  compact?: boolean;
}) => {
  const { me, nameOf } = usePeople();
  const assignment = assignmentOf(email);
  const { assignee, done } = assignment;
  if (!assignee && !done) return null;
  const name = assignee ? nameOf(assignee) : "";
  const label = assignmentLabel(assignment, name);
  const Icon = done ? CircleCheck : UserCheck;
  return (
    <span
      title={label}
      className={cn(
        "inline-flex shrink-0 items-center gap-1 rounded-full font-medium",
        compact ? "h-[18px] self-center px-1.5 text-[11px]" : "self-start px-2 py-0.5 text-[12px]",
        chipColors(isMine(email, me)),
      )}
    >
      <Icon size={compact ? 12 : 14} aria-hidden="true" />
      {compact ? (
        <>
          <span aria-hidden="true" className="max-w-14 truncate">
            {done ? m.mail_assigned_done() : name.split(" ")[0] || label}
          </span>
          <span className="sr-only">{label}</span>
        </>
      ) : (
        label
      )}
    </span>
  );
};
