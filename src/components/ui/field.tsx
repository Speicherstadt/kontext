/**
 * A field with its label, hint and error in one place. The label around the control names it; the
 * hint below describes it (`aria-describedby`), so a screen reader reads it on focus and not only
 * the label (WCAG 1.3.1, 3.3.2). An error marks the control invalid and is its error message
 * (`aria-invalid`, `aria-errormessage`, WAI-ARIA 1.2). Hint and error stay outside the label,
 * which would otherwise put them into the control's name.
 */
import { Slot } from "@radix-ui/react-slot";
import { type ReactElement, type ReactNode, useId } from "react";
import { Label } from "./input";

export const Field = ({
  label,
  hint,
  error,
  className,
  children,
}: {
  label: ReactNode;
  hint?: ReactNode;
  error?: ReactNode;
  /** For the label, which holds the label text and the control. */
  className?: string;
  /** The one control: Input, Textarea, Select or a native one. */
  children: ReactElement;
}) => {
  const id = useId();
  const [hintId, errorId] = [`${id}-hint`, `${id}-error`];
  return (
    <div className="flex flex-col gap-1.5">
      <Label className={className}>
        {label}
        <Slot
          aria-describedby={hint ? hintId : undefined}
          aria-invalid={error ? true : undefined}
          aria-errormessage={error ? errorId : undefined}
        >
          {children}
        </Slot>
      </Label>
      {hint ? (
        <p id={hintId} className="m-0 text-[12px] text-muted">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={errorId} role="alert" className="m-0 text-[12px] text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
};
