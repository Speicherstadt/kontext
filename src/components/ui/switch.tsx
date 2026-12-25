/**
 * An on/off switch: a button with role "switch", labelled by its text, or by `label` alone where
 * the text around it says what it is (e.g. a row in a list). With forced colours the system takes
 * every background away: there it has an outline, and on is filled in the system's highlight.
 */
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

export const Switch = ({
  checked,
  onChange,
  children,
  label,
  disabled,
  "aria-describedby": describedBy,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  children?: ReactNode;
  label?: string;
  disabled?: boolean;
  /** The hint to the switch (`useHint`): its description, not part of its name. */
  "aria-describedby"?: string;
}) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={label}
    aria-describedby={describedBy}
    disabled={disabled}
    onClick={() => onChange(!checked)}
    className={cn(
      "tap-area flex items-center justify-between gap-3 text-left text-[13px] disabled:cursor-not-allowed disabled:opacity-50",
      children ? "w-full pointer-coarse:min-h-11" : "shrink-0",
    )}
  >
    {children ? <span className="min-w-0">{children}</span> : null}
    <span
      aria-hidden="true"
      className={cn(
        "relative h-5 w-9 shrink-0 rounded-full transition-colors",
        "forced-colors:outline-1 forced-colors:-outline-offset-1 forced-colors:outline-[ButtonText]",
        checked ? "bg-primary forced-colors:bg-[Highlight]" : "bg-border",
      )}
    >
      <span
        className={cn(
          "absolute top-0.5 size-4 rounded-full bg-bg shadow-sm transition-transform",
          checked
            ? "translate-x-[18px] forced-colors:bg-[HighlightText]"
            : "translate-x-0.5 forced-colors:bg-[ButtonText]",
        )}
      />
    </span>
  </button>
);
