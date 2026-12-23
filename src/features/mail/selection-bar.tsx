/**
 * Above the list while mails are picked: what can be done with all of them at once. Mails of
 * several mailboxes ("Alle Posteingänge", search) are handled per mailbox; categories and moving
 * are offered when all are in one mailbox, as they belong to it. The actions stay on one line: what
 * does not fit goes behind "…" (lib/fitting.ts).
 */

import {
  Archive,
  Flag,
  FolderInput,
  ListChecks,
  Mail,
  MailOpen,
  MoreHorizontal,
  Paperclip,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  X,
} from "lucide-react";
import { Fragment, type ReactNode, useRef } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import {
  MenuContent,
  MenuItem,
  MenuLabel,
  MenuRoot,
  MenuSeparator,
  MenuTrigger,
} from "@/components/ui/menu";
import { useWidth } from "@/components/use-width";
import { fitting } from "@/lib/fitting";
import type { Picked } from "@/lib/selection";
import { m } from "@/paraglide/messages";
import { useCategories } from "../categories/queries";
import { SnoozeMenu } from "../snooze/snooze-menu";
import { TaskDialog } from "../tasks/task-dialog";
import { AnswerItems } from "./answer-items";
import { CategoryMenu, CategorySubmenu } from "./category-menu";
import { IconButton } from "./icon-button";
import { MoveSubmenu } from "./message-more-menu";
import { type SelectionActions, useSelectionActions } from "./selection-actions";

/** `iconSm` and the row's `gap-0.5`, in px. */
const BUTTON = 32;
const GAP = 2;

/** The tick box for all, how many are picked, and "Auswahl aufheben". */
const PickHeader = ({
  picked,
  allPicked,
  onPickAll,
  onClear,
}: Pick<Props, "picked" | "allPicked" | "onPickAll" | "onClear">) => (
  <div className="flex items-center gap-1">
    <label className="flex size-8 cursor-pointer items-center justify-center rounded-lg hover:bg-hover">
      <Checkbox
        ref={(box) => {
          if (box) box.indeterminate = !allPicked && picked.length > 0;
        }}
        checked={allPicked}
        aria-label={m.mail_select_all()}
        onChange={allPicked ? onClear : onPickAll}
      />
    </label>
    <span className="min-w-0 flex-1 truncate text-[14px] font-medium" aria-live="polite">
      {picked.length === 1 ? m.mail_selected_one() : m.mail_selected({ count: picked.length })}
    </span>
    <IconButton label={m.mail_selection_clear()} onClick={onClear}>
      <X size={16} />
    </IconButton>
  </div>
);

/** The folders to move to, by mailbox. */
const MoveMenu = ({ a }: { a: SelectionActions }) => (
  <MenuRoot>
    <MenuTrigger asChild>
      <IconButton label={m.mail_move()}>
        <FolderInput size={16} />
      </IconButton>
    </MenuTrigger>
    <MenuContent>
      {a.targets.map((group, index) => (
        <Fragment key={group.account.id}>
          {index > 0 ? <MenuSeparator /> : null}
          {a.targets.length > 1 ? (
            <MenuLabel>
              {/* As in the mail's own menu (message-more-menu.tsx). */}
              {group.account.isPersonal ? m.mail_own_mailbox() : group.account.name}
            </MenuLabel>
          ) : null}
          {group.targets.map((target) => (
            <MenuItem key={target.mailbox.id} onSelect={() => a.moveTo(target)}>
              {target.label}
            </MenuItem>
          ))}
        </Fragment>
      ))}
    </MenuContent>
  </MenuRoot>
);

/** An action as a button in the row and, where the row has no room for it, as an item of "…". */
type Action = { key: string; button: ReactNode; item: ReactNode };

/** An action that is only a click. */
const plainAction = (
  key: string,
  label: string,
  icon: ReactNode,
  run: () => void,
  disabled: boolean,
): Action => ({
  key,
  button: (
    <IconButton label={label} disabled={disabled} onClick={run}>
      {icon}
    </IconButton>
  ),
  item: (
    <MenuItem disabled={disabled} onSelect={run}>
      {icon} {label}
    </MenuItem>
  ),
});

/** What the narrowest list has room for next to "…"; these are always buttons. */
const FirstButtons = ({ a, none, inJunk, onClear }: RowProps & { none: boolean }) => (
  <>
    <IconButton label={m.mail_archive_action()} disabled={none} onClick={a.archive}>
      <Archive size={16} />
    </IconButton>
    <IconButton label={m.mail_delete()} disabled={none} onClick={a.remove}>
      <Trash2 size={16} />
    </IconButton>
    {a.toSnooze ? <SnoozeMenu targets={a.toSnooze} onLeave={onClear} small /> : null}
    <IconButton
      label={inJunk ? m.mail_spam_unmark() : m.mail_spam_mark()}
      disabled={none}
      onClick={a.toggleSpam}
    >
      {inJunk ? <ShieldCheck size={16} /> : <ShieldAlert size={16} />}
    </IconButton>
    <IconButton
      label={a.read ? m.mail_mark_read() : m.mail_mark_unread()}
      disabled={none}
      onClick={a.markRead}
    >
      {a.read ? <MailOpen size={16} /> : <Mail size={16} />}
    </IconButton>
    <IconButton
      label={a.flag ? m.mail_flag() : m.mail_unflag()}
      disabled={none}
      onClick={a.markFlag}
    >
      <Flag size={16} className={a.flag ? undefined : "fill-flag-ink text-flag-ink"} />
    </IconButton>
  </>
);

/** The actions that give way to "…", in the row's order. */
const useLaterActions = (a: SelectionActions, picked: Picked[]): Action[] => {
  const { accountId } = a;
  const categories = useCategories(accountId ?? undefined);
  const none = picked.length === 0;
  const category = accountId && categories.length ? { accountId, categories, picked, a } : null;
  return [
    plainAction("tasks", m.mail_tasks_action(), <ListChecks size={16} />, a.makeTasks, none),
    ...(accountId
      ? [
          plainAction(
            "forward",
            m.mail_forward_eml(),
            <Paperclip size={16} />,
            () => a.forwardAsFiles(accountId),
            none,
          ),
        ]
      : []),
    ...(category
      ? [
          {
            key: "category",
            button: <CategoryMenu {...category} />,
            item: <CategorySubmenu {...category} />,
          },
        ]
      : []),
    ...(a.targets.length
      ? [
          {
            key: "move",
            button: <MoveMenu a={a} />,
            item: <MoveSubmenu groups={a.targets} onPick={a.moveTo} />,
          },
        ]
      : []),
  ];
};

/**
 * "…": what the row has no room for and, while one mail is picked, answering: on a phone, where no
 * right-click opens the row's menu, the way to answer from the list.
 */
const MoreMenu = ({
  answer,
  actions,
  onClear,
}: {
  answer?: Picked;
  actions: Action[];
  onClear: () => void;
}) => (
  <MenuRoot>
    <MenuTrigger asChild>
      <IconButton label={m.mail_more()}>
        <MoreHorizontal size={16} />
      </IconButton>
    </MenuTrigger>
    <MenuContent>
      {answer ? <AnswerItems mail={answer} onDone={onClear} /> : null}
      {answer && actions.length ? <MenuSeparator /> : null}
      {actions.map(({ key, item }) => (
        <Fragment key={key}>{item}</Fragment>
      ))}
    </MenuContent>
  </MenuRoot>
);

type RowProps = {
  a: SelectionActions;
  picked: Picked[];
  inJunk: boolean;
  onClear: () => void;
  /** The one picked mail, where it can be answered. */
  answer?: Picked;
};

/** The actions for all picked mails at once, on one line. */
const ActionRow = (props: RowProps) => {
  const { a, picked, onClear, answer } = props;
  const row = useRef<HTMLDivElement>(null);
  const width = useWidth(row);
  const later = useLaterActions(a, picked);
  const first = a.toSnooze ? 6 : 5;
  const shown = Math.max(
    0,
    fitting({
      width,
      item: BUTTON,
      gap: GAP,
      count: first + later.length,
      menu: Boolean(answer),
    }) - first,
  );
  const hidden = later.slice(shown);
  return (
    <div ref={row} className="flex items-center gap-0.5">
      <FirstButtons {...props} none={picked.length === 0} />
      {later.slice(0, shown).map(({ key, button }) => (
        <Fragment key={key}>{button}</Fragment>
      ))}
      {answer || hidden.length ? (
        <MoreMenu answer={answer} actions={hidden} onClear={onClear} />
      ) : null}
    </div>
  );
};

type Props = {
  picked: Picked[];
  allPicked: boolean;
  onPickAll: () => void;
  onClear: () => void;
  /** The open folder, where mails are taken out of; none in combined lists. */
  folderId?: string;
  inJunk: boolean;
  /** Drafts are finished, not answered. */
  isDraft: boolean;
};

export const SelectionBar = (props: Props) => {
  const { picked, folderId, inJunk, isDraft, onClear } = props;
  const a = useSelectionActions({ picked, folderId, inJunk, onClear });
  return (
    <div className="flex flex-col gap-1">
      <PickHeader {...props} />
      <ActionRow
        a={a}
        picked={picked}
        inJunk={inJunk}
        onClear={onClear}
        answer={picked.length === 1 && !isDraft ? picked[0] : undefined}
      />
      {a.tasks ? (
        <TaskDialog
          starts={a.tasks}
          onClose={() => a.setTasks(null)}
          onArchive={a.archiveAndClear}
        />
      ) : null}
    </div>
  );
};
