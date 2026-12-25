/** Womit Kontext auf diesem Gerät öffnet: mit der Startseite oder mit der Mail. */
import { useId } from "react";
import { SettingsCard } from "@/components/settings-card";
import { OPEN_WITH, openWith } from "@/components/shell/open-with";
import { useHint } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import { m } from "@/paraglide/messages";

const LABELS = { "/start": m.nav_start, "/mail": m.nav_mail };

export const OpenWithCard = () => {
  const id = useId();
  const choice = openWith.use();
  const { describedBy, hint } = useHint(m.settings_open_with_hint(), "mt-1");
  return (
    <SettingsCard title={m.nav_start()}>
      <div className="flex items-center justify-between gap-3 text-[14px]">
        <label htmlFor={id}>{m.settings_open_with()}</label>
        <Select
          id={id}
          aria-describedby={describedBy}
          value={choice}
          onValueChange={(value) => openWith.set(value as typeof choice)}
          options={OPEN_WITH.map((value) => ({ value, label: LABELS[value]() }))}
          className="w-auto"
        />
      </div>
      {hint}
    </SettingsCard>
  );
};
