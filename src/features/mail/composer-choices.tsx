/**
 * What is chosen beside the switches of the composer's action bar: how long the links of "Vertraulich
 * senden" stay and when to remind. In a line of their own above the buttons where the row is too
 * narrow for them, so "Senden" keeps its place.
 */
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
    className="w-auto shrink-0"
  />
);

export const ComposerChoices = ({
  linkDays,
  onLinkDays,
  followUp,
  onFollowUp,
  signable,
}: {
  /** null when no one gets a link. */
  linkDays: number | null;
  onLinkDays: (days: number) => void;
  followUp: Date | null;
  onFollowUp: (at: Date | null) => void;
  /** "Unterschreiben" stands in the row, one switch more. */
  signable: boolean;
}) =>
  linkDays === null && !followUp ? null : (
    <div
      className={cn(
        "order-first flex basis-full flex-wrap gap-2",
        linkDays !== null && followUp
          ? "@[51rem]:order-none @[51rem]:basis-auto"
          : signable
            ? "@[46rem]:order-none @[46rem]:basis-auto"
            : "@[43rem]:order-none @[43rem]:basis-auto",
      )}
    >
      {linkDays === null ? null : <LinkDaysSelect days={linkDays} onPick={onLinkDays} />}
      {followUp ? <FollowUpSelect at={followUp} onPick={onFollowUp} /> : null}
    </div>
  );
