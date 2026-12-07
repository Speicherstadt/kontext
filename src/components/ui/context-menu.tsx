/**
 * A menu on right-click, at the pointer; from the keyboard (context-menu key, Shift+F10) below the
 * element. Built on the dropdown menu of `menu.tsx`, so the same items (`MenuItem`, `MenuSub`, …)
 * serve a "…" button and the right-click. The items render only while the menu is open: a list
 * of hundreds of rows pays nothing for them.
 *
 * The browser's own menu stays reachable with Shift (open the link in a new tab), and after a long
 * press on a phone (`use-long-press.ts` prevents the event) nothing opens: there it picks.
 */
import * as Menu from "@radix-ui/react-dropdown-menu";
import { Slot } from "@radix-ui/react-slot";
import {
  type FocusEvent,
  type MouseEvent,
  type ReactElement,
  type ReactNode,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { MenuContent } from "./menu";

type Opened = { x: number; y: number; fromKeyboard: boolean };

/**
 * Opened by a key, not a mouse: Chromium sends the event with button -1 (a mouse sends 2, Ctrl+click
 * on a Mac 0), at the middle of the element; the Pointer Events spec gives it the pointer type "";
 * a browser that knows no place for it sends 0/0.
 */
const isFromKeyboard = (event: MouseEvent) => {
  const native = event.nativeEvent as Partial<PointerEvent>;
  return (
    event.button === -1 || native.pointerType === "" || (event.clientX === 0 && event.clientY === 0)
  );
};

/** At the pointer, or, from the keyboard, at the element's bottom left corner. */
export const menuPlace = (event: MouseEvent<HTMLElement>): Opened => {
  if (!isFromKeyboard(event)) return { x: event.clientX, y: event.clientY, fromKeyboard: false };
  const box = event.currentTarget.getBoundingClientRect();
  return { x: box.left, y: box.bottom, fromKeyboard: true };
};

/**
 * Opened by keys, the first item takes the focus, as after the arrow key on a menu button. Radix
 * focuses the menu itself on opening; its own way to the first item listens for keys only from
 * the moment the menu is there, after the key that opened it.
 */
const focusFirstItem = (event: FocusEvent<HTMLElement>) => {
  if (event.target !== event.currentTarget) return;
  event.currentTarget
    .querySelector<HTMLElement>('[role^="menuitem"]:not([data-disabled])')
    ?.focus();
};

type Props = {
  /** The items, e.g. a component of `MenuItem`s; rendered only while the menu is open. */
  menu: ReactNode;
  /** Names the menu for screen readers, e.g. the mail's subject. */
  label: string;
  /** The one element the menu belongs to; it gets `onContextMenu`. */
  children: ReactElement;
};

export const ContextMenu = ({ menu, label, children }: Props) => {
  const [opened, setOpened] = useState<Opened | null>(null);
  const owner = useRef<HTMLElement | null>(null);
  const open = (event: MouseEvent<HTMLElement>) => {
    if (event.defaultPrevented || event.shiftKey) return;
    event.preventDefault();
    owner.current = event.currentTarget;
    setOpened(menuPlace(event));
  };
  return (
    <>
      <Slot onContextMenu={open}>{children}</Slot>
      {opened
        ? createPortal(
            // Not modal: a right-click on the next row closes this menu and opens that one.
            <Menu.Root
              open
              modal={false}
              onOpenChange={(stays) => {
                if (!stays) setOpened(null);
              }}
            >
              <Menu.Trigger asChild>
                {/* The point it opens from; fixed to the window, so in the body (a row may be moved by a transform). */}
                <span
                  aria-hidden="true"
                  className="pointer-events-none fixed size-0"
                  style={{ left: opened.x, top: opened.y }}
                />
              </Menu.Trigger>
              <MenuContent
                align="start"
                sideOffset={2}
                aria-label={label}
                // Radix names the menu by its trigger, which here is an empty point.
                aria-labelledby={undefined}
                onFocus={opened.fromKeyboard ? focusFirstItem : undefined}
                onCloseAutoFocus={(event) => {
                  event.preventDefault();
                  // Only a focus gone with the menu comes back; a dialog an item opened keeps its.
                  const now = document.activeElement;
                  if (now && now !== document.body) return;
                  owner.current?.focus({ preventScroll: true });
                }}
                // The menu has the keyboard: a key typed to find an item is no shortcut of the
                // page, which would act on the open mail, not on this row (use-shortcuts.ts).
                onKeyDown={(event) => event.stopPropagation()}
                // Inside the menu, a right-click is no request for the browser's menu.
                onContextMenu={(event) => event.preventDefault()}
              >
                {menu}
              </MenuContent>
            </Menu.Root>,
            document.body,
          )
        : null}
    </>
  );
};
