import type { Contact } from "@/contacts-core/queries";
import { callsForContact } from "@/lib/phone";
import { m } from "@/paraglide/messages";
import { usePhone } from "./queries";

export const PreviousCallNote = ({ contact }: { contact: Contact | null }) => {
  const { calls } = usePhone();
  const note = contact && callsForContact(calls, contact).find((call) => call.note.trim())?.note;
  if (!note) return null;
  return (
    <p className="m-0 max-h-24 overflow-y-auto whitespace-pre-wrap break-words text-[13px] text-muted">
      <strong className="font-medium">{m.phone_previous_note()}</strong>
      <br />
      {note}
    </p>
  );
};
