import { CheckboxField } from "@/components/ui/field";
import { m } from "@/paraglide/messages";

/** „Privat“ mit seinem Hinweis; 8 px zwischen Kästchen und Text, der Hinweis in 13 px. */
export const PrivateField = ({
  checked,
  onChange,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
}) => (
  <CheckboxField
    checked={checked}
    onChange={(e) => onChange(e.target.checked)}
    label={m.calendar_event_private()}
    hint={m.calendar_event_private_hint()}
    className="gap-0"
    labelClassName="gap-2"
    hintClassName="pl-6 text-[13px]"
  />
);
