/**
 * The mark „Erster Kontakt“ beside a sender from outside with whom the account had no mail before
 * (mail-core/first-contact.ts). Neutral, not a warning: most first mails are new customers. The
 * explanation as AddressedBadge: a tooltip on hover and keyboard focus, read out with the mark.
 */
import { Handshake } from "lucide-react";
import { Tooltip } from "@/components/ui/tooltip";
import { m } from "@/paraglide/messages";

export const FirstContactMark = () => (
  <Tooltip label={m.mail_first_contact_title()}>
    <span className="inline-flex h-[18px] shrink-0 items-center gap-1 rounded-full bg-subtle px-1.5 text-[11px] font-medium text-muted">
      <Handshake size={12} aria-hidden="true" />
      <span>{m.mail_first_contact()}</span>
      <span className="sr-only"> {m.mail_first_contact_title()}</span>
    </span>
  </Tooltip>
);
