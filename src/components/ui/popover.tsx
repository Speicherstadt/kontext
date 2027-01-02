/**
 * Popover der App (Glocke, Reaktionen, Farbwahl) auf Radix, nicht modal. Ein Klick oder Tipp
 * daneben schließt es nur, wie bei den Menüs (`OnlyClose`), außer es ist nur vom Überfahren offen
 * (`passing`).
 */
import * as Popover from "@radix-ui/react-popover";
import { type ComponentProps, createContext, useContext, useRef, useState } from "react";
import { cn } from "@/lib/cn";
import { OnlyClose } from "./only-close";

const Close = createContext<() => void>(() => undefined);

/**
 * Hält, ob das Popover offen ist, auch wenn der Aufrufer es nicht steuert: `PopoverContent` muss
 * es nach dem verworfenen Klick schließen können, und Radix gibt dafür nichts heraus.
 */
export const PopoverRoot = ({
  open,
  defaultOpen = false,
  onOpenChange,
  ...props
}: ComponentProps<typeof Popover.Root>) => {
  const [own, setOwn] = useState(defaultOpen);
  const change = (next: boolean) => {
    setOwn(next);
    onOpenChange?.(next);
  };
  return (
    <Close value={() => change(false)}>
      <Popover.Root open={open ?? own} onOpenChange={change} {...props} />
    </Close>
  );
};

export const PopoverTrigger = Popover.Trigger;
/** Woran der Inhalt hängt, wenn nicht am Knopf. */
export const PopoverAnchor = Popover.Anchor;
export const PopoverClose = Popover.Close;

/**
 * Der Inhalt, über einem Portal. Schließt ihn ein Druck daneben, bleibt der Fokus, wo der Druck
 * ihn hingesetzt hat, wie wenn Radix selbst schließt; sonst ginge er zurück auf den Knopf und
 * öffnete dessen Tooltip. `passing`: nur vom Überfahren offen, dann wirkt ein Klick daneben.
 */
export const PopoverContent = ({
  children,
  onCloseAutoFocus,
  passing = false,
  className,
  ...props
}: ComponentProps<typeof Popover.Content> & { passing?: boolean }) => {
  const close = useContext(Close);
  const beside = useRef(false);
  return (
    <Popover.Portal>
      <Popover.Content
        className={cn("enter-pop", className)}
        onCloseAutoFocus={(event) => {
          if (beside.current) event.preventDefault();
          else onCloseAutoFocus?.(event);
          beside.current = false;
        }}
        {...props}
      >
        {passing ? null : (
          <OnlyClose
            onClose={() => {
              beside.current = true;
              close();
            }}
          />
        )}
        {children}
      </Popover.Content>
    </Popover.Portal>
  );
};
