/** „An offene Mails erinnern“ eines gemeinsamen Postfachs (lib/open-deadline.ts), in seinem Dialog. */
import { Label } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { OPEN_DEADLINES, type OpenDeadline } from "@/lib/open-deadline";
import { m } from "@/paraglide/messages";

/** Auch im Protokoll (audit-text.ts). */
export const openDeadlineText = (days: number): string => {
  if (!days) return m.company_open_deadline_off();
  return days === 1 ? m.company_open_deadline_one() : m.company_open_deadline_days({ count: days });
};

export const OpenDeadlineField = ({
  value,
  onChange,
}: {
  value: OpenDeadline;
  onChange: (value: OpenDeadline) => void;
}) => (
  <Label>
    {m.company_open_deadline()}
    <Select
      value={String(value)}
      onValueChange={(next) => onChange(OPEN_DEADLINES.find((days) => String(days) === next) ?? 0)}
      options={OPEN_DEADLINES.map((days) => ({
        value: String(days),
        label: openDeadlineText(days),
        hint: days ? undefined : m.company_open_deadline_hint(),
        badge: days ? undefined : m.company_default(),
      }))}
    />
  </Label>
);
