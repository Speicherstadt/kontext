/**
 * The mark „Erster Kontakt“ beside a sender from outside with whom the account had no mail before
 * (mail-core/first-contact.ts). Neutral, not a warning: most first mails are new customers.
 */
import { UserPlus } from "lucide-react";
import { m } from "@/paraglide/messages";

export const FirstContactMark = () => (
  <span
    title={m.mail_first_contact_title()}
    className="inline-flex h-[18px] shrink-0 items-center gap-1 rounded-full bg-subtle px-1.5 text-[11px] font-medium text-muted"
  >
    <UserPlus size={12} aria-hidden="true" />
    {m.mail_first_contact()}
  </span>
);
