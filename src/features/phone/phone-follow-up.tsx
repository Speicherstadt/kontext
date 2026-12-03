import { useSession } from "@/auth/session";
import { Button } from "@/components/ui/button";
import { CAPABILITIES } from "@/jmap/client";
import { primaryEmail } from "@/lib/jscontact";
import { contactLink } from "@/lib/task-context";
import { m } from "@/paraglide/messages";
import { EventDialog } from "../calendar/event-dialog";
import { TaskDialog, type TaskStart } from "../tasks/task-dialog";
import type { Caller } from "./use-caller";

export type FollowUp = { type: "task"; start: TaskStart } | { type: "event" };

export const PhoneFollowUp = ({
  caller,
  open,
}: {
  caller: Caller;
  open: (followUp: FollowUp) => void;
}) => {
  const { data: session } = useSession();
  const accountId = session?.primaryAccounts[CAPABILITIES.mail];
  const contact = caller.contact;
  return (
    <div className="flex flex-wrap gap-2">
      <Button
        size="sm"
        disabled={!accountId}
        onClick={() => {
          if (!accountId) return;
          open({
            type: "task",
            start: {
              accountId,
              title: "",
              link: contact ? contactLink(contact, caller.name, primaryEmail(contact)) : undefined,
            },
          });
        }}
      >
        {m.tasks_new()}
      </Button>
      <Button size="sm" onClick={() => open({ type: "event" })}>
        {m.calendar_new()}
      </Button>
    </div>
  );
};

export const PhoneFollowUpDialog = ({
  followUp,
  close,
}: {
  followUp: FollowUp;
  close: () => void;
}) =>
  followUp.type === "task" ? (
    <TaskDialog starts={[followUp.start]} onClose={close} />
  ) : (
    <EventDialog eventId="new" event={undefined} onClose={close} />
  );
