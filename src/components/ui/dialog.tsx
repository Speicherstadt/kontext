import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { type ReactNode, useInsertionEffect, useRef } from "react";
import { cn } from "@/lib/cn";
import { isFocusLost, returnTarget } from "@/lib/focus";
import { m } from "@/paraglide/messages";
import { Problem } from "./problem";

type DialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  /** Read out with the title when the dialog opens; only text and inline elements (a `<p>`). */
  description?: ReactNode;
  children: ReactNode;
  className?: string;
  /**
   * `alertdialog` for a question that interrupts (confirm.tsx), read out as a warning (WAI-ARIA APG,
   * Alert Dialog Pattern: https://www.w3.org/WAI/ARIA/apg/patterns/alertdialog/).
   */
  role?: "dialog" | "alertdialog";
  /** Stays open on a click beside it, for what is shown only once. */
  keepOpenOutside?: boolean;
  /** Where focus goes on opening; by default the first field or button. */
  onOpenAutoFocus?: (event: Event) => void;
  /** Where focus goes on closing; by default back to what opened the dialog. */
  onCloseAutoFocus?: (event: Event) => void;
};

/**
 * Escape in a field with an open suggestion list closes the list, not the dialog around it; the same
 * for the suggestions of an input method.
 */
const keepOpenForList = (event: KeyboardEvent) => {
  const target = event.target;
  const inList =
    target instanceof HTMLElement &&
    target.closest('[role="combobox"][aria-expanded="true"]') !== null;
  if (inList || event.isComposing) event.preventDefault();
};

/**
 * Ein Feld hält beim Fokus Abstand zu den Aktionen, so hoch sie gerade sind: Eine Meldung, eine
 * Rückfrage oder eine zweite Reihe am Handy macht sie höher. Die 8 px lassen Platz für den Fokusring.
 */
const keepFieldsAbove = (actions: HTMLElement | null) => {
  const dialog = actions?.closest<HTMLElement>("[data-dialog]");
  if (!actions || !dialog) return;
  const observer = new ResizeObserver(() =>
    dialog.style.setProperty("--dialog-foot", `${actions.offsetHeight + 8}px`),
  );
  observer.observe(actions);
  return () => observer.disconnect();
};

/**
 * The footer of a dialog or form: the main action sits at the far right, "Cancel" and other
 * secondary actions to its left (DOM order = visual order, so Tab goes the same way). A
 * destructive or side action such as "Delete" goes in `leading`, at the far left.
 *
 * In einem Dialog bleibt sie am unteren Rand stehen, während der Inhalt darüber scrollt; sie ist dort
 * das letzte Element. Sie deckt den Rand des Dialogs mit ab, sonst schiene der Inhalt daneben durch.
 */
export const DialogActions = ({
  leading,
  problem = null,
  className,
  children,
}: {
  leading?: ReactNode;
  /** Warum die Aktion nicht ging. Steht hier, weil das Ende des Inhalts weggescrollt sein kann. */
  problem?: string | null;
  className?: string;
  children: ReactNode;
}) => (
  <div
    ref={keepFieldsAbove}
    data-dialog-actions
    className={cn(
      "flex flex-wrap items-center justify-end gap-2",
      // Der Abstand für Felder (--dialog-foot am Dialog) gilt nicht für die Knöpfe hier: Ihr Fokus
      // scrollte sonst den Inhalt weg, obwohl sie schon zu sehen sind.
      "in-data-dialog:tall:**:scroll-mb-[calc(-1*var(--dialog-foot,120px))]",
      "in-data-dialog:tall:dialog-actions-line in-data-dialog:tall:sticky in-data-dialog:bottom-0 in-data-dialog:z-10 in-data-dialog:-mx-5 in-data-dialog:-mt-2 in-data-dialog:bg-bg in-data-dialog:px-5 in-data-dialog:pt-3 in-data-dialog:pb-[max(env(safe-area-inset-bottom),20px)]",
      className,
    )}
  >
    {problem ? (
      <div className="basis-full">
        <Problem text={problem} />
      </div>
    ) : null}
    {leading ? <div className="mr-auto flex items-center gap-2">{leading}</div> : null}
    {children}
  </div>
);

/** A centered dialog on desktop, a bottom sheet on phones that stays above the keyboard. */
export const Dialog = ({
  open,
  onOpenChange,
  title,
  description,
  children,
  className,
  role = "dialog",
  keepOpenOutside = false,
  onOpenAutoFocus,
  onCloseAutoFocus,
}: DialogProps) => {
  // What had the focus when the dialog opened. Radix returns the focus there itself, but many
  // dialogs here open from the URL (?event=new): they mount open, and Radix then finds nothing to
  // return to, so the keyboard's place was lost to the page's top. A layout effect is too late:
  // since react-portal 1.3 the content mounts in the same commit, and React then focuses a field
  // with `autoFocus` before this component's layout effects. Insertion effects run before both.
  const opener = useRef<HTMLElement | null>(null);
  useInsertionEffect(() => {
    if (open) opener.current = returnTarget();
  }, [open]);
  const returnFocus = (event: Event) => {
    onCloseAutoFocus?.(event);
    if (event.defaultPrevented || !opener.current?.isConnected) return;
    event.preventDefault();
    // Was danach aufging (eine Rückfrage nach „Planen“), behält den Fokus.
    if (!isFocusLost()) return;
    opener.current.focus();
  };
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="enter-fade fixed inset-0 z-40 bg-black/30" />
        <DialogPrimitive.Content
          data-dialog
          className={cn(
            "enter-dialog dialog-fit fixed z-50 flex max-h-(--dialog-room) flex-col gap-4 scroll-py-2 overflow-y-auto border border-border bg-bg p-5 shadow-xl outline-none",
            // Above the keyboard on a phone: fixed sits on the page, which iOS doesn't shorten.
            "inset-x-0 bottom-[var(--keyboard-height,0px)] rounded-t-2xl",
            // Nicht `safe-bottom`: Das ließe ohne Home-Balken nur 8 px, neben 20 px an den Seiten.
            "pb-[max(env(safe-area-inset-bottom),20px)]",
            // Den unteren Rand bringen die Aktionen mit; ein Feld hält beim Fokus Abstand zu ihnen.
            "has-data-dialog-actions:tall:scroll-pb-[var(--dialog-foot,120px)] has-data-dialog-actions:pb-0",
            // Centered in what one sees: a keyboard over the page (tablet) covers its lower part.
            "md:inset-auto md:top-(--dialog-middle) md:left-1/2 md:w-[min(520px,calc(100vw-32px))] md:-translate-x-1/2 md:-translate-y-1/2 md:rounded-2xl",
            className,
          )}
          role={role}
          onOpenAutoFocus={onOpenAutoFocus}
          onCloseAutoFocus={returnFocus}
          onEscapeKeyDown={keepOpenForList}
          onInteractOutside={(event) => keepOpenOutside && event.preventDefault()}
        >
          <div className="flex items-start gap-3">
            {/* Ein langer Dateiname im Titel bricht um, statt „Schließen“ hinauszuschieben. */}
            <div className="flex min-w-0 flex-1 flex-col gap-1 wrap-anywhere">
              <DialogPrimitive.Title className="m-0 text-[18px] font-semibold">
                {title}
              </DialogPrimitive.Title>
              {description ? (
                <DialogPrimitive.Description className="m-0 text-[13px] text-muted">
                  {description}
                </DialogPrimitive.Description>
              ) : (
                <DialogPrimitive.Description className="sr-only">
                  {title}
                </DialogPrimitive.Description>
              )}
            </div>
            <DialogPrimitive.Close
              aria-label={m.common_close()}
              className="tap-area flex size-8 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-hover hover:text-fg"
            >
              <X size={16} />
            </DialogPrimitive.Close>
          </div>
          {children}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
};
