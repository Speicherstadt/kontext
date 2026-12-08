/**
 * A menu on right-click, at the pointer; from the keyboard (context-menu key, Shift+F10) below the
 * element. Built on the dropdown menu of `menu.tsx`, so the same items (`MenuItem`, `MenuSub`, …)
 * serve a "…" button and the right-click. The items render only while the menu is open: a list
 * of hundreds of rows pays nothing for them. `MenuAt` is the menu alone, for an element React does
 * not reach: a link in a mail's frame (link-menu.tsx).
 *
 * The browser's own menu stays reachable with Shift (open the link in a new tab). A finger's long
 * press opens nothing either: on a phone the menu's actions are on the screen ("…", the selection
 * bar), and where the press picks (`use-long-press.ts` prevents the event), it keeps doing so.
 */
import * as Menu from "@radix-ui/react-dropdown-menu";
import { Slot } from "@radix-ui/react-slot";
import {
  type FocusEvent,
  type MouseEvent,
  type ReactElement,
  type ReactNode,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { MenuContent } from "./menu";

/** Where the menu opens, in the window's coordinates, and whether keys opened it. */
export type MenuPlace = { x: number; y: number; fromKeyboard: boolean };

/**
 * Opened by a key, not a mouse: Chromium sends the event with button -1 (a mouse sends 2, Ctrl+click
 * on a Mac 0), at the middle of the element; the Pointer Events spec gives it the pointer type "";
 * a browser that knows no place for it sends 0/0.
 */
const isFromKeyboard = (event: globalThis.MouseEvent) => {
  const { pointerType } = event as Partial<PointerEvent>;
  return event.button === -1 || pointerType === "" || (event.clientX === 0 && event.clientY === 0);
};

/**
 * A right-click or key for this menu: not with Shift (the browser's own menu), not a finger's long
 * press (the system's), not one something else already took.
 */
export const isMenuRequest = (event: globalThis.MouseEvent) =>
  !event.defaultPrevented &&
  !event.shiftKey &&
  (event as Partial<PointerEvent>).pointerType !== "touch";

/**
 * At the pointer, or, from the keyboard, at the bottom left corner of the element it is for.
 * `frame` is the top left corner of the frame the element lies in (a mail's body), if any.
 */
export const menuPlace = (
  event: globalThis.MouseEvent,
  element: Element,
  frame = { x: 0, y: 0 },
): MenuPlace => {
  if (!isFromKeyboard(event))
    return { x: frame.x + event.clientX, y: frame.y + event.clientY, fromKeyboard: false };
  const box = element.getBoundingClientRect();
  return { x: frame.x + box.left, y: frame.y + box.bottom, fromKeyboard: true };
};

const FOCUSABLE = "a[href], button, input, select, textarea, [tabindex]";

/**
 * What the menu is for and gets the focus back: the link or button clicked or focused inside the
 * element (a folder's row holds its link and "…"), else the element itself.
 */
const ownerOf = (event: MouseEvent<HTMLElement>): HTMLElement => {
  const inner = (event.target as HTMLElement).closest<HTMLElement>(FOCUSABLE);
  return inner && event.currentTarget.contains(inner) ? inner : event.currentTarget;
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
  /**
   * The one element the menu belongs to; it gets `onContextMenu`. It may hold several controls
   * (a row with its link and "…"); the menu then opens below, and gives the focus back to, the one
   * the event came from.
   */
  children: ReactElement;
};

export const ContextMenu = ({ menu, label, children }: Props) => {
  const [opened, setOpened] = useState<{ place: MenuPlace; owner: HTMLElement } | null>(null);
  const open = (event: MouseEvent<HTMLElement>) => {
    // React lets the event bubble out of a portal: a dialog or "…" menu the row opened is not it.
    const outside = !event.currentTarget.contains(event.target as Node);
    if (!isMenuRequest(event.nativeEvent) || outside) return;
    event.preventDefault();
    const owner = ownerOf(event);
    setOpened({ place: menuPlace(event.nativeEvent, owner), owner });
  };
  return (
    <>
      <Slot onContextMenu={open}>{children}</Slot>
      <MenuAt
        place={opened?.place ?? null}
        label={label}
        menu={menu}
        owner={opened?.owner ?? null}
        onClose={() => setOpened(null)}
      />
    </>
  );
};

type MenuAtProps = {
  /** Where it is open; closed while null. */
  place: MenuPlace | null;
  menu: ReactNode;
  label: string;
  /** What gets the focus back when the menu closes; may lie in a frame (a link in a mail). */
  owner: HTMLOrSVGElement | null;
  onClose: () => void;
};

/** The menu itself, open at `place`: for `ContextMenu` and for an element in a frame. */
export const MenuAt = ({ place, menu, label, owner, onClose }: MenuAtProps) =>
  place
    ? createPortal(
        // Not modal: a right-click on the next row closes this menu and opens that one. Opened
        // anew at another place (the next link in a mail), it starts there afresh.
        <Menu.Root
          key={`${place.x},${place.y}`}
          open
          modal={false}
          onOpenChange={(stays) => {
            if (!stays) onClose();
          }}
        >
          <Menu.Trigger asChild>
            {/* The point it opens from; fixed to the window, so in the body (a row may be moved by a transform). */}
            <span
              aria-hidden="true"
              className="pointer-events-none fixed size-0"
              style={{ left: place.x, top: place.y }}
            />
          </Menu.Trigger>
          <MenuContent
            align="start"
            sideOffset={2}
            // Off the window's edge, as tooltips and selects keep it.
            collisionPadding={8}
            aria-label={label}
            // Radix names the menu by its trigger, which here is an empty point.
            aria-labelledby={undefined}
            onFocus={place.fromKeyboard ? focusFirstItem : undefined}
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              // Only a focus gone with the menu comes back; a dialog an item opened keeps its.
              const now = document.activeElement;
              if (now && now !== document.body) return;
              owner?.focus({ preventScroll: true });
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
    : null;
