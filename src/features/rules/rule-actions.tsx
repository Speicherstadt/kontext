/** The checkbox of a rule's action and the two actions with a hint to their field. */
import type { ReactNode } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import { useHint } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { m } from "@/paraglide/messages";

/** A checkbox for an action, with its own fields below while it is on. */
export const Action = ({
  label,
  checked,
  onChange,
  describedBy,
  children,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  /** The hint to the checkbox (`useHint`). */
  describedBy?: string;
  children?: ReactNode;
}) => (
  <div className="flex flex-col gap-2">
    <label className="flex pointer-coarse:min-h-11 items-center gap-2.5 text-[14px]">
      <Checkbox
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        aria-describedby={describedBy}
      />
      {label}
    </label>
    {checked && children ? <div className="pl-[26px]">{children}</div> : null}
  </div>
);

/** Die Adresse zum Weiterleiten; der Hinweis darunter beschreibt das Feld. */
export const ForwardAddress = ({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) => {
  const hint = useHint(m.rules_action_forward_hint());
  return (
    <div className="flex flex-col gap-1.5">
      <Input
        type="email"
        aria-label={m.rules_forward_address()}
        aria-describedby={hint.describedBy}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="name@firma.de"
      />
      {hint.hint}
    </div>
  );
};

/** „Auch auf die Mails anwenden, die schon im Posteingang liegen“ mit seinem Hinweis. */
export const ApplyExisting = ({
  checked,
  onChange,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
}) => {
  const hint = useHint(m.rules_apply_hint());
  return (
    <div className="flex flex-col gap-1 rounded-lg bg-subtle px-3 py-2.5">
      <Action
        label={m.rules_apply_existing()}
        checked={checked}
        onChange={onChange}
        describedBy={hint.describedBy}
      />
      <div className="pl-[26px]">{hint.hint}</div>
    </div>
  );
};
