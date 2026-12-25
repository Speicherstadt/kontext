/**
 * Ein Feld mit Label, Hinweis und Fehler an einer Stelle. Das Label um das Feld gibt ihm den
 * Namen; der Hinweis darunter beschreibt es (`aria-describedby`), damit ein Screenreader ihn beim
 * Fokus vorliest und nicht nur das Label (WCAG 1.3.1, 3.3.2). Ein Fehler macht das Feld ungültig
 * und ist seine Fehlermeldung (`aria-invalid`, `aria-errormessage`, WAI-ARIA 1.2); er beschreibt
 * es zugleich, denn `aria-errormessage` allein lesen NVDA, VoiceOver (macOS) und TalkBack beim
 * Fokus nicht vor (https://adrianroselli.com/2023/04/exposing-field-errors.html). Hinweis und
 * Fehler stehen außerhalb des Labels, sonst wären sie Teil des Namens.
 */
import { Slot } from "@radix-ui/react-slot";
import { type ComponentProps, type ReactElement, type ReactNode, useId } from "react";
import { cn } from "@/lib/cn";
import { Checkbox } from "./checkbox";
import { Label } from "./input";

/**
 * Der Hinweis unter einem Feld und die ID, auf die das Feld mit `aria-describedby` zeigt. Für
 * Stellen, deren Aufbau `Field` nicht abdeckt (ein Knopf neben dem Feld, die Checkbox vor ihrem
 * Label); sonst `Field`.
 */
export const useHint = (text?: ReactNode, className?: string) => {
  const id = useId();
  return {
    describedBy: text ? id : undefined,
    hint: text ? (
      <p id={id} className={cn("m-0 text-[12px] text-muted", className)}>
        {text}
      </p>
    ) : null,
  };
};

/**
 * Eine Checkbox vor ihrem Label, der Hinweis darunter auf Höhe des Labeltexts. Der Hinweis steht
 * nicht im Label (sonst wäre er Teil des Namens), sondern beschreibt die Checkbox. Maße der
 * Vorgabe: Checkbox 16 px, Abstand 10 px, Hinweis 12 px; `labelClassName` und `hintClassName`
 * für Abweichungen.
 */
export const CheckboxField = ({
  label,
  hint,
  className,
  labelClassName,
  hintClassName,
  ...checkbox
}: Omit<ComponentProps<typeof Checkbox>, "aria-describedby"> & {
  label: ReactNode;
  hint: ReactNode;
  /** Für den Block aus Label und Hinweis. */
  className?: string;
  labelClassName?: string;
  hintClassName?: string;
}) => {
  const described = useHint(hint, cn("pl-[26px]", hintClassName));
  return (
    <div className={cn("flex flex-col gap-0.5", className)}>
      <label
        className={cn("flex items-start gap-2.5 text-[14px] pointer-coarse:py-3", labelClassName)}
      >
        <Checkbox
          {...checkbox}
          aria-describedby={described.describedBy}
          className="mt-0.5 size-4 shrink-0"
        />
        {label}
      </label>
      {described.hint}
    </div>
  );
};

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
  /** Für das Label, das Text und Feld umschließt. */
  className?: string;
  /** Das eine Feld: Input, Textarea, Select oder ein natives. */
  children: ReactElement;
}) => {
  const described = useHint(hint);
  const errorId = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <Label className={className}>
        {label}
        <Slot
          aria-describedby={
            [described.describedBy, error ? errorId : undefined].filter(Boolean).join(" ") ||
            undefined
          }
          aria-invalid={error ? true : undefined}
          aria-errormessage={error ? errorId : undefined}
        >
          {children}
        </Slot>
      </Label>
      {described.hint}
      {error ? (
        <p id={errorId} role="alert" className="m-0 text-[12px] text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
};
