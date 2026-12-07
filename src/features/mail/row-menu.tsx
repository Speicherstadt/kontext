/**
 * The right-click menu of a mail in the list (ui/context-menu.tsx). On a mail that is picked it
 * works on all picked mails, otherwise on this one: what the selection bar does, and for one mail
 * also answering. The task dialog lives with the list, since the menu goes away when it closes.
 */
import {
  Archive,
  ListChecks,
  Mail,
  MailOpen,
  Paperclip,
  ShieldAlert,
  ShieldCheck,
  Star,
  Tag,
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
import { TaskDialog, type TaskStart } from "../tasks/task-dialog";
import { AnswerItems } from "./answer-items";
import type { Row } from "./list-frame";
import type { useListPicks } from "./list-picks";
import { MoveSubmenu } from "./message-more-menu";
import { useSelectionActions } from "./selection-actions";
import { type Actions, CategoryChecks } from "./selection-bar";

type Where = { folderId?: string; inJunk: boolean; isDraft: boolean };

/** The categories of the one mailbox the mails are in, where it has any. */
const CategorySubmenu = ({
  accountId,
  picked,
  a,
}: {
  accountId: string;
  picked: Picked[];
  a: Actions;
}) => {
  const categories = useCategories(accountId);
  if (!categories.length) return null;
  return (
    <MenuSub>
      <MenuSubTrigger>
        <Tag size={16} /> {m.categories_menu()}
      </MenuSubTrigger>
      <MenuSubContent aria-label={m.categories_menu()}>
        <CategoryChecks accountId={accountId} categories={categories} picked={picked} a={a} />
      </MenuSubContent>
    </MenuSub>
  );
};

/** Archive, delete, read, flag and spam, as the selection bar's buttons. */
const MarkItems = ({ a, inJunk }: { a: Actions; inJunk: boolean }) => (
  <>
    <MenuItem onSelect={a.archive}>
      <Archive size={16} /> {m.mail_archive_action()}
    </MenuItem>
    <MenuItem onSelect={a.remove}>
      <Trash2 size={16} /> {m.mail_delete()}
    </MenuItem>
    <MenuItem onSelect={a.markRead}>
      {a.read ? <MailOpen size={16} /> : <Mail size={16} />}
      {a.read ? m.mail_mark_read() : m.mail_mark_unread()}
    </MenuItem>
    <MenuItem onSelect={a.markFlag}>
      <Star size={16} className={a.flag ? undefined : "fill-warn text-warn"} />
      {a.flag ? m.mail_flag() : m.mail_unflag()}
    </MenuItem>
    <MenuItem onSelect={a.toggleSpam}>
      {inJunk ? <ShieldCheck size={16} /> : <ShieldAlert size={16} />}
      {inJunk ? m.mail_spam_unmark() : m.mail_spam_mark()}
    </MenuItem>
  </>
);

type MenuProps = Where & {
  picked: Picked[];
  onClear: () => void;
  onTasks: (starts: TaskStart[]) => void;
};

/** The mails a task is made from, and what ends their selection. */
type TaskRequest = { starts: TaskStart[]; picked: Picked[]; onClear: () => void };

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
  });
  return <TaskDialog starts={request.starts} onClose={onClose} onArchive={a.archiveAndClear} />;
};

const RowMenu = ({ picked, folderId, inJunk, isDraft, onClear, onTasks }: MenuProps) => {
  const a = useSelectionActions({ picked, folderId, inJunk, onClear });
  const { accountId } = a;
  return (
    <>
      {picked.length === 1 && !isDraft ? (
        <>
          <AnswerItems mail={picked[0]!} onDone={onClear} />
          <MenuSeparator />
        </>
      ) : null}
      <MarkItems a={a} inJunk={inJunk} />
      {a.targets.length || accountId ? <MenuSeparator /> : null}
      {a.targets.length ? <MoveSubmenu groups={a.targets} onPick={a.moveTo} /> : null}
      {accountId ? <CategorySubmenu accountId={accountId} picked={picked} a={a} /> : null}
      <MenuSeparator />
      <MenuItem onSelect={() => onTasks(a.taskStarts())}>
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

/** Each row's menu, and the task dialog one of them may open. */
export const useRowMenu = (picks: Picks, accountOf: (row: Row) => string, where: Where) => {
  const [tasks, setTasks] = useState<TaskRequest | null>(null);
  const menuFor = (row: Row): ReactNode => {
    const inPicks = picks.selected.has(pickKey(accountOf(row), row.email.id));
    const picked = inPicks ? picks.picked : [{ accountId: accountOf(row), email: row.email }];
    const onClear = inPicks ? picks.clear : () => undefined;
    return (
      <RowMenu
        {...where}
        picked={picked}
        onClear={onClear}
        onTasks={(starts) => setTasks({ starts, picked, onClear })}
      />
    );
  };
  const dialog = tasks ? (
    <RowTasks request={tasks} where={where} onClose={() => setTasks(null)} />
  ) : null;
  return { menuFor, dialog };
};
