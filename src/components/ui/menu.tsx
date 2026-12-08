import * as Menu from "@radix-ui/react-dropdown-menu";
import { Check, ChevronRight } from "lucide-react";
import { type ComponentProps, type ReactNode, useEffect } from "react";
import { cn } from "@/lib/cn";

/**
 * Nicht modal: Ein modales Menü versteckt den Rest der Seite mit aria-hidden, deren Links aber
 * fokussierbar bleiben (axe: aria-hidden-focus). Escape schließt es und gibt den Fokus an den
 * Knopf zurück; ein Klick oder Tipp daneben schließt es nur (`OnlyClose`).
 */
export const MenuRoot = ({ modal = false, ...props }: ComponentProps<typeof Menu.Root>) => (
  <Menu.Root modal={modal} {...props} />
);
export const MenuTrigger = Menu.Trigger;

const contentClass =
  "z-50 max-h-[70dvh] min-w-52 overflow-y-auto rounded-xl border border-border bg-bg p-1 text-[14px] shadow-lg";
const itemClass =
  "flex h-9 cursor-pointer items-center gap-2.5 rounded-lg px-2.5 outline-none data-[highlighted]:bg-hover";

/**
 * Solange ein Menü offen ist, schließt ein Klick oder Tipp daneben es nur, wie bei einem
 * modalen Menü: Die Mail unter dem Finger öffnet nicht. Radix schließt ein nicht modales Menü
 * beim Drücken und lässt den Klick durch; den Klick nach einem Druck außerhalb jedes Menüs
 * verwirft dies hier, bevor die Seite ihn sieht. Ein Druck ohne Klick (ein Wischen) lässt
 * nichts zurück: Der nächste Druck oder die nächste Taste räumt auf.
 */
const OnlyClose = () => {
  useEffect(() => {
    const drop = (event: MouseEvent) => {
      event.preventDefault();
      event.stopPropagation();
      clear();
    };
    const clear = () => {
      window.removeEventListener("click", drop, true);
      window.removeEventListener("pointerdown", clear, true);
      window.removeEventListener("pointercancel", clear, true);
      window.removeEventListener("keydown", clear, true);
    };
    const press = (event: PointerEvent) => {
      if (event.button > 0) return; // ein Rechtsklick auf die nächste Zeile öffnet deren Menü
      if (event.target instanceof Element && event.target.closest('[role="menu"]')) return;
      clear();
      // Während dieser Druck läuft angemeldet, warten die Listener auf das, was danach kommt.
      window.addEventListener("click", drop, true);
      window.addEventListener("pointerdown", clear, true);
      window.addEventListener("pointercancel", clear, true);
      window.addEventListener("keydown", clear, true);
    };
    window.addEventListener("pointerdown", press, true);
    // Das Menü geht mit dem Druck; was der Druck angelegt hat, bleibt bis zu seinem Klick.
    return () => window.removeEventListener("pointerdown", press, true);
  }, []);
  return null;
};

export const MenuContent = ({
  className,
  children,
  ...props
}: ComponentProps<typeof Menu.Content>) => (
  <Menu.Portal>
    <Menu.Content sideOffset={6} align="end" className={cn(contentClass, className)} {...props}>
      <OnlyClose />
      {children}
    </Menu.Content>
  </Menu.Portal>
);

export const MenuItem = ({ className, ...props }: ComponentProps<typeof Menu.Item>) => (
  <Menu.Item className={cn(itemClass, "data-[disabled]:opacity-50", className)} {...props} />
);

export const MenuLabel = ({ children }: { children: ReactNode }) => (
  <Menu.Label className="px-2.5 pt-2 pb-1 text-[12px] font-medium text-muted">
    {children}
  </Menu.Label>
);

export const MenuSeparator = () => <Menu.Separator className="my-1 h-px bg-border" />;

/** An item that is on or off; it stays open, so several can be switched in a row. */
export const MenuCheckboxItem = ({
  className,
  children,
  ...props
}: ComponentProps<typeof Menu.CheckboxItem>) => (
  <Menu.CheckboxItem
    onSelect={(event) => event.preventDefault()}
    className={cn(itemClass, className)}
    {...props}
  >
    {children}
    <Menu.ItemIndicator className="ml-auto text-fg">
      <Check size={16} />
    </Menu.ItemIndicator>
  </Menu.CheckboxItem>
);

export const MenuRadioGroup = Menu.RadioGroup;

/** One of several choices; the chosen one has a check mark. */
export const MenuRadioItem = ({
  className,
  children,
  ...props
}: ComponentProps<typeof Menu.RadioItem>) => (
  <Menu.RadioItem className={cn(itemClass, className)} {...props}>
    {children}
    <Menu.ItemIndicator className="ml-auto text-fg">
      <Check size={16} />
    </Menu.ItemIndicator>
  </Menu.RadioItem>
);

/** A menu inside a menu: the item opens it on hover, click or the arrow key. */
export const MenuSub = Menu.Sub;

export const MenuSubTrigger = ({
  className,
  children,
  ...props
}: ComponentProps<typeof Menu.SubTrigger>) => (
  <Menu.SubTrigger className={cn(itemClass, "data-[state=open]:bg-hover", className)} {...props}>
    {children}
    <ChevronRight size={16} className="ml-auto text-muted" />
  </Menu.SubTrigger>
);

/**
 * Focus on the parent menu itself, not on one of its items, means the pointer left the trigger
 * without entering another item: Radix then closes the submenu unless the move pointed in the
 * submenu's direction (react-menu MenuContentImpl, onItemLeave). A menu at the right edge opens
 * its submenu to the left, so a move straight onto a submenu item would close it.
 */
const keepOpenOnMenuFocus = (event: Event) => {
  if (event.target instanceof Element && event.target.getAttribute("role") === "menu") {
    event.preventDefault();
  }
};

export const MenuSubContent = ({
  className,
  children,
  onFocusOutside,
  ...props
}: ComponentProps<typeof Menu.SubContent>) => (
  <Menu.Portal>
    <Menu.SubContent
      sideOffset={4}
      className={cn(contentClass, className)}
      onFocusOutside={(event) => {
        onFocusOutside?.(event);
        keepOpenOnMenuFocus(event);
      }}
      {...props}
    >
      {children}
    </Menu.SubContent>
  </Menu.Portal>
);
