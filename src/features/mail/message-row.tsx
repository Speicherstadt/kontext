/**
 * One mail in the list: who, when, subject, categories, preview; and its picture, which turns into
 * the box to pick it when the mouse is over it, on keyboard focus and while picking (like Gmail). Picking
 * also works with Shift/Ctrl on the line and, on phones, by a long press. On phones the line can
 * be swiped to the left or right (what that does is set per device). A right-click opens its menu
 * (row-menu.tsx).
 */
import { Link, useParams } from "@tanstack/react-router";
import type { MouseEvent, PointerEvent, ReactNode } from "react";
import { Highlighted } from "@/components/highlighted";
import { ContextMenu } from "@/components/ui/context-menu";
import { useLongPress } from "@/components/use-long-press";
import { useMediaQuery } from "@/components/use-media-query";
import { useSwipe } from "@/components/use-swipe";
import { isFlagged, isUnread } from "@/jmap/mail";
import type { EmailSummary } from "@/jmap/types";
import { categoriesOn } from "@/lib/categories";
import { cn } from "@/lib/cn";
import { displayName, formatAddressList } from "@/lib/format";
import { notesOf } from "@/lib/mail-notes";
import type { Picture, PictureKey } from "@/lib/photo";
import { rowFace } from "@/lib/row-face";
import { rowClick } from "@/lib/selection";
import { directionOf, type SwipeAction, withoutArchive } from "@/lib/swipe";
import { tasksOfMail } from "@/lib/tasks";
import { useOpenedPreview, useShownSubject } from "@/mail-core/opened-mails";
import { NO_HISTORY, type SenderHistory } from "@/mail-core/sender-history";
import { useSwipeSettings } from "@/mail-core/swipe-settings";
import { m } from "@/paraglide/messages";
import { useCategoryMap } from "../categories/queries";
import { useTasks } from "../tasks/queries";
import { AssignmentChip } from "./assignment";
import type { Row } from "./list-frame";
import { type DraggedMail, useStartMailDrag } from "./mail-drag";
import { MarksLine, PickColumn, TopLine } from "./message-row-parts";
import { ReadersMark } from "./readers";
import { SwipeBackdrop } from "./swipe-backdrop";
import type { Answer, Group } from "./use-thread-info";

type Props = {
  row: Row;
  active: boolean;
  showRecipient: boolean;
  /** A draft opens in the composer to be finished. */
  isDraft: boolean;
  drag: DraggedMail | undefined;
  /** Some mail is picked (or the phone's "Auswählen" is on): every row shows its box, and on a
   *  phone a tap on the line picks. */
  selecting: boolean;
  selected: boolean;
  /** Picks or drops the mail; with Shift, the range from the last one picked or opened. */
  onPick: (shift: boolean) => void;
  /** A click opens the mail, also the one already open. */
  onOpen?: () => void;
  /** Who answered it and when (undefined: not answered, or not known yet). */
  answer?: Answer;
  /** In a shared mailbox the answer names the colleague. */
  shared?: boolean;
  /** Alle Zeilen sind mir zugewiesen („Mir zugewiesen“): Dann trägt keine die Marke dafür. */
  allMine?: boolean;
  /** The own address it went to, if not the main one (lib/own-addresses.ts `addressBadge`). */
  addressedTo?: string | null;
  /** What the account had with a sender from outside before (mail-core/sender-history.ts). */
  history?: SenderHistory;
  /** Grouped as conversations: the conversation this line stands for. */
  group?: Group;
  /** Open for more than this many working days; the deadline of its shared mailbox. */
  overdue?: number;
  /** The sender's picture (features/photos `usePictureOf`), found once for the whole list. */
  pictureOf: (person: PictureKey) => Picture;
  /** A swipe on the phone let go far enough. */
  onSwipe: (action: SwipeAction) => void;
  /** In „Geplant“: von dort führt nur das Löschen weg (mail-core/scheduled-mails.ts). */
  scheduled?: boolean;
  /** The items of its right-click menu. */
  menu: ReactNode;
};

/**
 * Click, long press and swipe on the line: a click opens (or picks, with Shift/Ctrl or while
 * picking on a phone), a long press picks, a swipe does what is set for its side.
 */
const useRowGestures = ({
  selecting,
  onPick,
  onOpen,
  onSwipe,
  scheduled,
}: Pick<Props, "selecting" | "onPick" | "onOpen" | "onSwipe" | "scheduled">) => {
  const phone = !useMediaQuery("(min-width: 768px)");
  const finger = useMediaQuery("(pointer: coarse)");
  const settings = useSwipeSettings();
  const swipes = scheduled ? withoutArchive(settings) : settings;
  const swipe = useSwipe(swipes, onSwipe);
  // A long press picks the mail; the finger sliding on afterwards is no swipe any more.
  const pickByPress = useLongPress(() => {
    swipe.handlers.onPointerCancel();
    onPick(false);
  });
  const onClick = (event: MouseEvent) => {
    // Both are asked, so neither keeps a stale "swallow the next click". Only a finger's click
    // ends a press or a swipe: after a drag the browser sends none, and Enter (detail 0) must
    // still open the line.
    const pressed = pickByPress.consumeClick();
    const swiped = swipe.consumeClick();
    if ((swiped || pressed) && event.detail > 0) return event.preventDefault();
    const does = rowClick({
      shift: event.shiftKey,
      ctrl: event.ctrlKey || event.metaKey,
      picking: selecting,
      touch: phone || finger,
    });
    if (does === "open") return onOpen?.();
    event.preventDefault();
    onPick(does === "range");
  };
  const handlers = {
    ...pickByPress.handlers,
    onClick,
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      pickByPress.handlers.onPointerDown(event);
      swipe.handlers.onPointerDown(event);
    },
    onPointerMove: (event: PointerEvent<HTMLElement>) => {
      pickByPress.handlers.onPointerMove(event);
      swipe.handlers.onPointerMove(event);
    },
    onPointerUp: (event: PointerEvent<HTMLElement>) => {
      pickByPress.handlers.onPointerUp();
      swipe.handlers.onPointerUp(event);
    },
    onPointerCancel: () => {
      pickByPress.handlers.onPointerCancel();
      swipe.handlers.onPointerCancel();
    },
  };
  return { phone, swipes, offset: swipe.offset, handlers };
};

/** The categories of the mail and an open task made from it. */
const useRowExtras = (email: EmailSummary, accountId: string | undefined) => {
  // Combined lists name each row's account; a folder's list is the route's account.
  const routeAccount = useParams({ strict: false }).accountId;
  const account = accountId ?? routeAccount ?? "";
  const categories = categoriesOn(email.keywords, useCategoryMap()[account] ?? []);
  const task = tasksOfMail(useTasks().tasks, email.id, email.threadId).find(
    (candidate) => candidate.status !== "done",
  );
  return { categories, hasTask: Boolean(task), account };
};

/** Markiert oder ausgewählt: die ganze Zeile getönt, offen oder unter der Maus kräftiger. */
const rowColors = ({
  flagged,
  selected,
  active,
}: {
  flagged: boolean;
  selected: boolean;
  active: boolean;
}) => {
  if (flagged) return cn("bg-flag hover:bg-flag-strong", (active || selected) && "bg-flag-strong");
  if (selected) return cn("bg-accent/8 hover:bg-accent/12", active && "bg-accent/12");
  return cn("hover:bg-hover", active && "bg-subtle");
};

export const MessageRow = ({
  row,
  active,
  showRecipient,
  isDraft,
  drag,
  selecting,
  selected,
  onPick,
  onOpen,
  answer,
  shared = false,
  allMine = false,
  addressedTo,
  history = NO_HISTORY,
  group,
  overdue,
  pictureOf,
  onSwipe,
  scheduled,
  menu,
}: Props) => {
  const { email, account } = row;
  const unread = group ? group.unread : isUnread(email);
  const flagged = isFlagged(email);
  const subject = useShownSubject(email);
  const openedPreview = useOpenedPreview(email.id);
  const { categories, hasTask, account: accountId } = useRowExtras(email, account?.id);
  const who = showRecipient
    ? formatAddressList(email.to)
    : group && group.count > 1
      ? group.names.map((name) => name.split(" ")[0]).join(", ")
      : displayName(email.from?.[0]);
  const face = rowFace(email, { showRecipient, latest: group?.latest });
  const boxShown = selecting || selected;
  const { phone, swipes, offset, handlers } = useRowGestures({
    selecting,
    onPick,
    onOpen,
    onSwipe,
    scheduled,
  });
  const startMailDrag = useStartMailDrag();
  return (
    <div className="relative overflow-hidden rounded-[10px]">
      {offset ? (
        <SwipeBackdrop
          action={swipes[directionOf(offset)]}
          side={directionOf(offset)}
          unread={unread}
          flagged={flagged}
        />
      ) : null}
      <div
        className={cn(
          "group relative flex rounded-[10px]",
          // The link's focus ring, around the whole row and inside it: outside the link the row
          // cuts it off, and only its left edge was left, a bar between picture and text.
          "has-[a:focus-visible]:[outline:var(--focus-ring)] has-[a:focus-visible]:-outline-offset-2",
          rowColors({ flagged, selected, active }),
          offset !== 0 && !flagged && "bg-bg",
        )}
        style={offset ? { transform: `translateX(${offset}px)` } : undefined}
      >
        <PickColumn
          boxShown={boxShown}
          selected={selected}
          subject={subject}
          face={{ name: face.name, ...pictureOf(face.photo) }}
          onPick={onPick}
        />
        <ContextMenu label={subject || m.mail_no_subject()} menu={menu}>
          <Link
            to="."
            search={(prev) => ({
              ...prev,
              email: email.id,
              account: account?.id,
              compose: isDraft ? "draft" : undefined,
              source: undefined,
            })}
            aria-current={active ? "true" : undefined}
            draggable={drag && !phone ? true : undefined}
            onDragStart={
              drag && !phone
                ? (event) => startMailDrag(event, drag)
                : (event) => event.preventDefault()
            }
            {...handlers}
            className="flex min-w-0 flex-1 touch-pan-y py-3 pr-3 pl-2 text-left text-fg no-underline outline-none [-webkit-touch-callout:none]"
          >
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <TopLine
                row={row}
                who={who}
                unread={unread}
                group={group}
                assignment={shared && !allMine ? <AssignmentChip email={email} compact /> : null}
              />
              <span className={cn("truncate", unread && "font-semibold")}>
                <Highlighted text={subject || m.mail_no_subject()} terms={row.highlight} />
              </span>
              <MarksLine
                row={row}
                readers={
                  shared ? (
                    <ReadersMark accountId={accountId} email={email} grouped={Boolean(group)} />
                  ) : null
                }
                answer={answer}
                shared={shared}
                overdue={overdue}
                noted={group ? group.noted : notesOf(email).length > 0}
                addressedTo={addressedTo}
                history={history}
                hasTask={hasTask}
                categories={categories}
                openedPreview={openedPreview}
              />
            </span>
          </Link>
        </ContextMenu>
      </div>
    </div>
  );
};
