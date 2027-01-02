/** Ein Umschalter zwischen Ansichten desselben Inhalts; der gewählte Knopf ist gedrückt. */
import { cn } from "@/lib/cn";

export const ViewSwitch = <Value extends string>({
  label,
  describedBy,
  options,
  value,
  onChange,
}: {
  label: string;
  describedBy?: string;
  options: readonly (readonly [Value, () => string])[];
  value: Value;
  onChange: (value: Value) => void;
}) => (
  // biome-ignore lint/a11y/useSemanticElements: auf einem <fieldset> wirkt `segments` nicht
  <div
    role="group"
    aria-label={label}
    aria-describedby={describedBy}
    className="segments flex w-fit gap-0.5 rounded-[10px] bg-subtle p-1"
  >
    {options.map(([option, name]) => (
      <button
        key={option}
        type="button"
        aria-pressed={value === option}
        onClick={() => onChange(option)}
        className={cn(
          "tap-area h-7 rounded-md px-3 text-[13px]",
          value === option ? "bg-bg font-medium text-fg shadow-sm" : "text-muted hover:text-fg",
        )}
      >
        {name()}
      </button>
    ))}
  </div>
);
