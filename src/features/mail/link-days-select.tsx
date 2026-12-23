/** How long the links of "Vertraulich senden" stay, in the composer's action bar. */
import { Select } from "@/components/ui/select";
import { m } from "@/paraglide/messages";
import { LINK_DAY_CHOICES } from "./use-encrypted-send";

export const LinkDaysSelect = ({
  days,
  onPick,
}: {
  days: number;
  onPick: (days: number) => void;
}) => (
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
