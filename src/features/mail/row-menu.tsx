/**
 * The right-click menu of a mail in the list (ui/context-menu.tsx). On a mail that is picked it
 * works on all picked mails, otherwise on this one: what the selection bar does, and for one mail
 * also answering. Its dialogs (task, snooze time) live with the list, since the menu goes away.
 */
import {
  AlarmClock,
  Archive,
  Flag,
  ListChecks,
  Mail,
  MailOpen,
  Paperclip,
  ShieldAlert,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { type ReactNode, useState } from "react";
import {
  MenuItem,
  MenuSeparator,
  MenuSub,
  MenuSubContent,
  MenuSubTrigger,
} from "@/components/ui/menu";
import { type Picked, pickKey } from "@/lib/selection";
import { m } from "@/paraglide/messages";
import { useCategories } from "../categories/queries";
import { SnoozeItems, type SnoozeTarget, SnoozeTimeDialog, useSnooze } from "../snooze/snooze-menu";
import { TaskDialog, type TaskStart } from "../tasks/task-dialog";
import { AnswerItems } from "./answer-items";
import { CategorySubmenu } from "./category-menu";
import type { Row } from "./list-frame";
import type { useListPicks } from "./list-picks";
import { MoveSubmenu } from "./message-more-menu";
import { type SelectionActions, useSelectionActions } from "./selection-actions";

type Where = { folderId?: string; inJunk: boolean; isDraft: boolean };

/** Archive, delete, read, flag and spam, as the selection bar's buttons. */
const MarkItems = ({ a, inJunk }: { a: SelectionActions; inJunk: boolean }) => (
  <>
    {a.archive ? (
      <MenuItem onSelect={a.archive}>
        <Archive size={16} /> {m.mail_archive_action()}
      </MenuItem>
    ) : null}
    <MenuItem onSelect={a.remove}>
      <Trash2 size={16} /> {m.mail_delete()}
    </MenuItem>
    <MenuItem onSelect={a.markRead}>
      {a.read ? <MailOpen size={16} /> : <Mail size={16} />}
      {a.read ? m.mail_mark_read() : m.mail_mark_unread()}
    </MenuItem>
    <MenuItem onSelect={a.markFlag}>
      <Flag size={16} className={a.flag ? undefined : "fill-flag-ink text-flag-ink"} />
      {a.flag ? m.mail_flag() : m.mail_unflag()}
    </MenuItem>
    {a.toggleSpam ? (
      <MenuItem onSelect={a.toggleSpam}>
        {inJunk ? <ShieldCheck size={16} /> : <ShieldAlert size={16} />}
        {inJunk ? m.mail_spam_unmark() : m.mail_spam_mark()}
      </MenuItem>
    ) : null}
  </>
);

/**
 * A dialog an item opens; it lives with the list, since the menu goes away when it closes. Each
 * keeps the mails it is for and what ends their selection.
 */
type RowDialog =
  | { kind: "tasks"; starts: TaskStart[]; picked: Picked[]; onClear: () => void }
  | { kind: "snooze"; targets: SnoozeTarget[]; onClear: () => void };

type TaskRequest = Extract<RowDialog, { kind: "tasks" }>;

type MenuProps = Where & {
  picked: Picked[];
  onClear: () => void;
  onMoved: (keys: string[]) => void;
  onDialog: (dialog: RowDialog) => void;
};

/** "Wiedervorlage" with its times, where the mails' folders allow it. */
const SnoozeSubmenu = ({
  targets,
  onClear,
  onDialog,
}: {
  targets: SnoozeTarget[];
  onClear: () => void;
  onDialog: MenuProps["onDialog"];
}) => {
  const snooze = useSnooze();
  return (
    <MenuSub>
      <MenuSubTrigger>
        <AlarmClock size={16} /> {m.mail_snooze()}
      </MenuSubTrigger>
      <MenuSubContent aria-label={m.mail_snooze()}>
        <SnoozeItems
          onPick={(until) => {
            onClear();
            void snooze(targets, until);
          }}
          onPickTime={() => onDialog({ kind: "snooze", targets, onClear })}
        />
      </MenuSubContent>
    </MenuSub>
  );
};

/**
 * The task dialog, which outlives the menu; like from the selection bar it may archive the mails
 * after (task-dialog.tsx).
 */
const RowTasks = ({
  request,
  where,
  onClose,
}: {
  request: TaskRequest;
  where: Where;
  onClose: () => void;
}) => {
  const { picked, onClear } = request;
  const a = useSelectionActions({
    picked,
    folderId: where.folderId,
    inJunk: where.inJunk,
    onClear,
    onMoved: onClear,
  });
  return <TaskDialog starts={request.starts} onClose={onClose} onArchive={a.archiveForTask} />;
};

const RowMenu = ({ picked, folderId, inJunk, isDraft, onClear, onMoved, onDialog }: MenuProps) => {
  const a = useSelectionActions({ picked, folderId, inJunk, onClear, onMoved });
  const { accountId } = a;
  const categories = useCategories(accountId ?? undefined);
  return (
    <>
      {picked.length === 1 && !isDraft ? (
        <>
          <AnswerItems mail={picked[0]!} onDone={onClear} />
          <MenuSeparator />
        </>
      ) : null}
      <MarkItems a={a} inJunk={inJunk} />
      {a.toSnooze ? (
        <SnoozeSubmenu targets={a.toSnooze} onClear={onClear} onDialog={onDialog} />
      ) : null}
      {a.targets.length || accountId ? <MenuSeparator /> : null}
      {a.targets.length ? <MoveSubmenu groups={a.targets} onPick={a.moveTo} /> : null}
      {accountId && categories.length ? (
        <CategorySubmenu accountId={accountId} categories={categories} picked={picked} a={a} />
      ) : null}
      <MenuSeparator />
      <MenuItem
        onSelect={() => onDialog({ kind: "tasks", starts: a.taskStarts(), picked, onClear })}
      >
        <ListChecks size={16} />
        {picked.length === 1 ? m.tasks_from_mail_title() : m.mail_tasks_action()}
      </MenuItem>
      {accountId ? (
        <MenuItem onSelect={() => a.forwardAsFiles(accountId)}>
          <Paperclip size={16} /> {m.mail_forward_eml()}
        </MenuItem>
      ) : null}
    </>
  );
};

type Picks = ReturnType<typeof useListPicks>;

/** Each row's menu, and the dialog one of its items may open. */
export const useRowMenu = (picks: Picks, accountOf: (row: Row) => string, where: Where) => {
  const [dialog, setDialog] = useState<RowDialog | null>(null);
  const menuFor = (row: Row): ReactNode => {
    const inPicks = picks.selected.has(pickKey(accountOf(row), row.email.id));
    return (
      <RowMenu
        {...where}
        picked={inPicks ? picks.picked : [{ accountId: accountOf(row), email: row.email }]}
        onClear={inPicks ? picks.clear : () => undefined}
        onMoved={inPicks ? picks.unpick : () => undefined}
        onDialog={setDialog}
      />
    );
  };
  const close = () => setDialog(null);
  const shown =
    dialog?.kind === "tasks" ? (
      <RowTasks request={dialog} where={where} onClose={close} />
    ) : dialog?.kind === "snooze" ? (
      <SnoozeTimeDialog targets={dialog.targets} onLeave={dialog.onClear} onClose={close} />
    ) : null;
  return { menuFor, dialog: shown };
};
