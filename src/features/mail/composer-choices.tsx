/**
 * What is chosen beside the switches of the composer's action bar: how long the links of "Vertraulich
 * senden" stay and when to remind. In a line of their own above the buttons where the row is too
 * narrow for them, so "Senden" keeps its place. There the switches are in the menu or further off, so
 * the line itself says what a time is for; otherwise it reads like "Später senden".
 */
import { AlarmClock, Link2 } from "lucide-react";
import type { ReactNode } from "react";
import { Select } from "@/components/ui/select";
import { cn } from "@/lib/cn";
import { m } from "@/paraglide/messages";
import { FollowUpSelect } from "./follow-up-select";
import { LINK_DAY_CHOICES } from "./use-encrypted-send";

const LinkDaysSelect = ({ days, onPick }: { days: number; onPick: (days: number) => void }) => (
  <Select
    aria-label={m.secure_link_days()}
    title={m.secure_link_days()}
    value={String(days)}
    onValueChange={(value) => onPick(Number(value))}
    options={LINK_DAY_CHOICES.map((choice) => ({
      value: String(choice),
      label: m.secure_link_days_option({ days: choice }),
    }))}
    size="sm"
    variant="ghost"
    className="w-auto shrink-0 px-1.5"
  />
);

/** From which width the choices stand in the row; written out, as Tailwind looks for whole names. */
const FITS = {
  linkDays: {
    row: "@[43rem]:order-none @[43rem]:basis-auto @[43rem]:pl-0",
    lead: "@[43rem]:hidden",
  },
  followUp: {
    row: "@[54.5rem]:order-none @[54.5rem]:basis-auto @[54.5rem]:pl-0",
    lead: "@[54.5rem]:hidden",
  },
  /** With "Unterschreiben", one switch more. */
  signable: {
    row: "@[57.5rem]:order-none @[57.5rem]:basis-auto @[57.5rem]:pl-0",
    lead: "@[57.5rem]:hidden",
  },
  both: {
    row: "@[54rem]:order-none @[54rem]:basis-auto @[54rem]:pl-0",
    lead: "@[54rem]:hidden",
  },
};

const fitOf = (links: boolean, reminder: boolean, signable: boolean): keyof typeof FITS => {
  if (links) return reminder ? "both" : "linkDays";
  return signable ? "signable" : "followUp";
};

/** One choice, led by its icon and name while it stands above the buttons. */
const Choice = ({
  lead,
  leadClass,
  children,
}: {
  lead: ReactNode;
  leadClass: string;
  children: ReactNode;
}) => (
  <span className="inline-flex items-center gap-0.5 text-[13px]">
    {/* The select has the full name for screen readers. */}
    <span aria-hidden="true" className={cn("flex items-center gap-1.5 text-muted", leadClass)}>
      {lead}
    </span>
    {children}
  </span>
);

type Props = {
  /** null when no one gets a link. */
  linkDays: number | null;
  onLinkDays: (days: number) => void;
  followUp: Date | null;
  onFollowUp: (at: Date | null) => void;
  signable: boolean;
};

export const ComposerChoices = ({
  linkDays,
  onLinkDays,
  followUp,
  onFollowUp,
  signable,
}: Props) => {
  if (linkDays === null && !followUp) return null;
  const fits = FITS[fitOf(linkDays !== null, followUp !== null, signable)];
  return (
    // Indented so the icons stand above the icon of the first button.
    <div className={cn("order-first flex basis-full flex-wrap gap-x-3 gap-y-3 pl-2.5", fits.row)}>
      {followUp ? (
        <Choice
          leadClass={fits.lead}
          lead={
            <>
              <AlarmClock size={16} /> {m.mail_follow_up_label()}
            </>
          }
        >
          <FollowUpSelect at={followUp} onPick={onFollowUp} />
        </Choice>
      ) : null}
      {linkDays === null ? null : (
        <Choice leadClass={fits.lead} lead={<Link2 size={16} />}>
          <LinkDaysSelect days={linkDays} onPick={onLinkDays} />
        </Choice>
      )}
    </div>
  );
};
