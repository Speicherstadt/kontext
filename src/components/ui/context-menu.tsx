/**
 * A menu on right-click, at the pointer; from the keyboard (context-menu key, Shift+F10) below the
 * element. Built on the dropdown menu of `menu.tsx`, so the same items (`MenuItem`, `MenuSub`, …)
 * serve a "…" button and the right-click. The items render only while the menu is open: a list
 * of hundreds of rows pays nothing for them. `MenuAt` is the menu alone, for an element React does
 * not reach: a link in a mail's frame (link-menu.tsx).
 *
 * The browser's own menu stays reachable with Shift (open the link in a new tab), and stays in
 * fields and on marked text (paste, copy). A finger's long press opens nothing either: on a phone
 * the menu's actions are on the screen ("…", the selection bar), and where the press picks
 * (`use-long-press.ts` prevents the event), it keeps doing so.
 */
import * as Menu from "@radix-ui/react-dropdown-menu";
import { Slot } from "@radix-ui/react-slot";
import {
  type FocusEvent,
  type MouseEvent,
  type ReactElement,
  type ReactNode,
  useEffect,
  useRef,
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
 * A finger's long press. `fingerPressed`: a finger pressed last, as Safari on an iPad sends the
 * menu's event as from no finger; a key is never one.
 */
export const isFingerPress = (event: globalThis.MouseEvent, fingerPressed = false) =>
  (event as Partial<PointerEvent>).pointerType === "touch" ||
  (fingerPressed && !isFromKeyboard(event));

/**
 * A right-click or key for this menu: not with Shift (the browser's own menu), not a finger's long
 * press (the system's), not one something else already took. Shift+F10 still opens it: Firefox
 * takes the Shift off before the page sees the event (widget/gtk/nsGtkKeyUtils.cpp,
 * `MaybeDispatchContextMenuEvent`; widget/windows/nsWindow.cpp), Chromium sends it without Shift.
 */
export const isMenuRequest = (event: globalThis.MouseEvent, fingerPressed = false) =>
  !event.defaultPrevented && !event.shiftKey && !isFingerPress(event, fingerPressed);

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
 * Whether an element inside takes the focus: not a hidden input, not a disabled one (also through a `fieldset`), not
 * one out of the tab order, not one the browser does not show (it would not take the focus).
 * `opacity: 0` counts as shown. A browser without `checkVisibility` (Safari before 17.4, jsdom)
 * counts all as shown.
 */
const takesFocus = (element: HTMLElement) =>
  !element.matches(":disabled, [tabindex^='-'], input[type='hidden']") &&
  (element.checkVisibility?.({ visibilityProperty: true }) ?? true);

/**
 * What the menu is for and gets the focus back: the link or button clicked or focused inside the
 * element (a folder's row holds its link and "…"), else the element itself if it takes the focus,
 * else the first element in it that does (a calendar in the sidebar is a row around its checkbox),
 * else the element as it is.
 */
const ownerOf = (event: MouseEvent<HTMLElement>): HTMLElement => {
  const row = event.currentTarget;
  const inner = (event.target as HTMLElement).closest<HTMLElement>(FOCUSABLE);
  if (inner && row.contains(inner)) return inner;
  if (row.matches(FOCUSABLE)) return row;
  const first = Array.from(row.querySelectorAll<HTMLElement>(FOCUSABLE)).find(takesFocus);
  return first ?? row;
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

/**
 * Where one types: the browser's menu pastes and corrects the spelling. A box or a round button
 * takes no text; on a calendar in the sidebar it is all the keyboard reaches (calendar-list.tsx).
 */
const EDITABLE =
  "input:not([type='checkbox'], [type='radio']), textarea, select, [contenteditable]:not([contenteditable='false'])";

/**
 * Text marked in the element, also by a drag from or into the next one (then only one end lies
 * inside): the browser's menu copies just that. A marking that only touches it, such as a triple
 * click's up to the start of the next paragraph, marks nothing of it.
 */
const marksText = (element: HTMLElement) => {
  const marked = window.getSelection();
  if (!marked || marked.isCollapsed) return false;
  return Array.from({ length: marked.rangeCount }, (_, at) => marked.getRangeAt(at)).some(
    (range) => {
      if (!range.intersectsNode(element)) return false;
      // Only the part inside the element: does it hold a letter?
      const part = range.cloneRange();
      const inside = document.createRange();
      inside.selectNodeContents(element);
      if (part.compareBoundaryPoints(Range.START_TO_START, inside) < 0)
        part.setStart(inside.startContainer, inside.startOffset);
      if (part.compareBoundaryPoints(Range.END_TO_END, inside) > 0)
        part.setEnd(inside.endContainer, inside.endOffset);
      return part.toString() !== "";
    },
  );
};

/**
 * Whether the browser's own menu stays: with Shift; after a finger's long press; for an event from
 * a portal (React lets it bubble out of a dialog or "…" menu the row opened); in a field, on marked
 * text, and on what `keep` names.
 */
const leftToBrowser = (
  event: MouseEvent<HTMLElement>,
  { marked, finger }: { marked: boolean; finger: boolean },
  keep?: string,
) => {
  const target = event.target as HTMLElement;
  const row = event.currentTarget;
  if (!isMenuRequest(event.nativeEvent, finger) || !row.contains(target)) return true;
  if (target.closest(EDITABLE) || marked) return true;
  const kept = keep ? target.closest(keep) : null;
  return Boolean(kept && row.contains(kept) && kept !== row);
};

type Props = {
  /**
   * The items, e.g. a component of `MenuItem`s; rendered only while the menu is open. Without any
   * (none apply right now), the browser's menu shows.
   */
  menu: ReactNode;
  /** Names the menu for screen readers, e.g. the mail's subject. */
  label: string;
  /**
   * The one element the menu belongs to; it gets `onContextMenu`. It may hold several controls
   * (a row with its link and "…"); the menu then opens below, and gives the focus back to, the one
   * the event came from. Itself no control, the first one inside gets it back (a row's checkbox).
   */
  children: ReactElement;
  /**
   * Elements inside that keep the browser's menu (open a link in a new tab, save a picture), as a
   * selector; fields and marked text always do.
   */
  keep?: string;
};

export const ContextMenu = ({ menu, label, children, keep }: Props) => {
  const [opened, setOpened] = useState<{ place: MenuPlace; owner: HTMLElement } | null>(null);
  /**
   * Whether text was marked as the right button went down: on a Mac the browser marks the word
   * under the pointer before the menu's event, which is no marking of one's own.
   */
  const markedBefore = useRef<boolean | null>(null);
  /** Whether a finger pressed last: Safari on an iPad sends the menu's event as from no finger. */
  const finger = useRef(false);
  const press = (event: MouseEvent<HTMLElement>) => {
    const right = event.button === 2 || (event.button === 0 && event.ctrlKey);
    markedBefore.current = right ? marksText(event.currentTarget) : null;
  };
  const open = (event: MouseEvent<HTMLElement>) => {
    // Keys press no button: what a Ctrl+click without a menu (a new tab off the Mac) left is old.
    const before = isFromKeyboard(event.nativeEvent) ? null : markedBefore.current;
    markedBefore.current = null;
    const marked = before ?? marksText(event.currentTarget);
    if (!menu || leftToBrowser(event, { marked, finger: finger.current }, keep)) return;
    event.preventDefault();
    // The word the Mac marked goes with it, or the next right-click here would find it marked.
    if (before === false && marksText(event.currentTarget))
      window.getSelection()?.removeAllRanges();
    const owner = ownerOf(event);
    setOpened({ place: menuPlace(event.nativeEvent, owner), owner });
  };
  return (
    <>
      <Slot
        onPointerDown={(event) => {
          finger.current = event.pointerType === "touch";
        }}
        onMouseDown={press}
        onContextMenu={open}
      >
        {children}
      </Slot>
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

/**
 * A dialog an item opens remembers what had the focus as its opener and gives it back on closing
 * (dialog.tsx); that would be the item, gone with the menu. So the element the menu belongs to takes
 * the focus as an item is chosen, before the item acts (Radix sends `menu.itemSelect` to it, also
 * from a submenu, which lies in a portal of its own). Not for a check item: its menu stays open.
 */
const useFocusOwnerOnSelect = (open: boolean, owner: HTMLOrSVGElement | null) => {
  useEffect(() => {
    if (!open || !owner) return;
    const chosen = (event: Event) => {
      if ((event.target as Element).getAttribute("role") === "menuitemcheckbox") return;
      owner.focus({ preventScroll: true });
    };
    document.addEventListener("menu.itemSelect", chosen, true);
    return () => document.removeEventListener("menu.itemSelect", chosen, true);
  }, [open, owner]);
};

/** The menu itself, open at `place`: for `ContextMenu` and for an element in a frame. */
export const MenuAt = ({ place, menu, label, owner, onClose }: MenuAtProps) => {
  useFocusOwnerOnSelect(Boolean(place), owner);
  return place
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
};
