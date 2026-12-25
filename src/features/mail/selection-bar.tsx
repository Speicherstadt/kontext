/**
 * Above the list while mails are picked: what can be done with all of them at once. Mails of
 * several mailboxes ("Alle Posteingänge", search) are handled per mailbox; categories and moving
 * are offered when all are in one mailbox, as they belong to it. The actions stay on one line: what
 * does not fit goes behind "…" (lib/fitting.ts).
 */

import { useParams } from "@tanstack/react-router";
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
import { useBarFocus } from "@/components/use-bar-focus";
import { rootFontSize, useWidth } from "@/components/use-width";
import { fitting } from "@/lib/fitting";
import { isSnoozable, type Picked } from "@/lib/selection";
import { m } from "@/paraglide/messages";
import { useCategories } from "../categories/queries";
import { SnoozeMenu } from "../snooze/snooze-menu";
import { TaskDialog } from "../tasks/task-dialog";
import { AnswerItems } from "./answer-items";
import { CategoryMenu, CategorySubmenu } from "./category-menu";
import { IconButton } from "./icon-button";
import { MoveSubmenu } from "./message-more-menu";
import { type SelectionActions, useSelectionActions } from "./selection-actions";

/** `iconSm` und das `gap-0.5` der Zeile, in rem: Sie wachsen mit der Schriftgröße des Browsers. */
const BUTTON = 2;
const GAP = 0.125;

/** The tick box for all, how many are picked, and "Auswahl aufheben". */
const PickHeader = ({
  picked,
  allPicked,
  onPickAll,
  onClear,
  query,
}: Pick<Props, "picked" | "allPicked" | "onPickAll" | "onClear" | "query">) => (
  <div className="flex items-center gap-1">
    <label className="flex size-8 items-center justify-center rounded-lg hover:bg-hover">
      <Checkbox
        ref={(box) => {
          if (box) box.indeterminate = !allPicked && picked.length > 0;
        }}
        checked={allPicked}
        aria-label={m.mail_select_all()}
        onChange={allPicked ? onClear : onPickAll}
      />
    </label>
    <span className="shrink-0 text-[14px] font-medium" aria-live="polite">
      {picked.length === 1 ? m.mail_selected_one() : m.mail_selected({ count: picked.length })}
    </span>
    <span className="min-w-0 flex-1 truncate text-[14px] text-muted">
      {query ? `· ${query}` : null}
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

/** Eine Aktion als Knopf in der Zeile und, wo dafür kein Platz ist, als Eintrag unter „…“. */
type Action = { key: string; button: ReactNode; item: ReactNode };

/** Eine Aktion, die nur ein Klick ist. */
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

/** Bleiben immer Knöpfe: Sie passen auch bei doppelt so großer Schrift neben „…“. */
const FirstButtons = ({ a, none, onClear }: RowProps & { none: boolean }) => (
  <>
    {a.archive ? (
      <IconButton label={m.mail_archive_action()} disabled={none} onClick={a.archive}>
        <Archive size={16} />
      </IconButton>
    ) : null}
    <IconButton label={m.mail_delete()} disabled={none} onClick={a.remove}>
      <Trash2 size={16} />
    </IconButton>
    {a.toSnooze ? <SnoozeMenu targets={a.toSnooze} onLeave={onClear} small /> : null}
  </>
);

/** Spam, gelesen und markiert: je nach Auswahl setzen oder zurücknehmen. */
const markActions = (a: SelectionActions, inJunk: boolean, none: boolean): Action[] => [
  ...(a.toggleSpam
    ? [
        plainAction(
          "spam",
          inJunk ? m.mail_spam_unmark() : m.mail_spam_mark(),
          inJunk ? <ShieldCheck size={16} /> : <ShieldAlert size={16} />,
          a.toggleSpam,
          none,
        ),
      ]
    : []),
  plainAction(
    "read",
    a.read ? m.mail_mark_read() : m.mail_mark_unread(),
    a.read ? <MailOpen size={16} /> : <Mail size={16} />,
    a.markRead,
    none,
  ),
  plainAction(
    "flag",
    a.flag ? m.mail_flag() : m.mail_unflag(),
    <Flag size={16} className={a.flag ? undefined : "fill-flag-ink text-flag-ink"} />,
    a.markFlag,
    none,
  ),
];

/** Was „…“ weicht, in der Reihenfolge der Zeile. */
const useLaterActions = ({ a, picked, inJunk }: RowProps): Action[] => {
  const { accountId } = a;
  const categories = useCategories(accountId ?? undefined);
  const none = picked.length === 0;
  const category = accountId && categories.length ? { accountId, categories, picked, a } : null;
  return [
    ...markActions(a, inJunk, none),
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
 * „…“: was nicht in die Zeile passt, und bei einer gewählten Mail das Antworten. Am Handy, wo kein
 * Rechtsklick das Menü der Zeile öffnet, ist das der Weg, aus der Liste zu antworten.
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
  /** Die eine gewählte Mail, wenn man auf sie antworten kann. */
  answer?: Picked;
};

/** Die Aktionen für alle gewählten Mails, in einer Zeile. */
const ActionRow = (props: RowProps) => {
  const { a, picked, onClear, answer } = props;
  const row = useRef<HTMLDivElement>(null);
  const width = useWidth(row) / rootFontSize();
  const later = useLaterActions(props);
  const first = 1 + (a.archive ? 1 : 0) + (a.toSnooze ? 1 : 0);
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
  /** Die Leiste geht mit dem Fokus darin (use-bar-focus.ts). */
  onLeave: () => void;
  /** The open folder, where mails are taken out of; none in combined lists. */
  folderId?: string;
  inJunk: boolean;
  /** Drafts are finished, not answered. */
  isDraft: boolean;
  /** Der Suchbegriff der Liste: Die Leiste verdeckt sein Feld. */
  query?: string;
};

export const SelectionBar = (props: Props) => {
  const { picked, folderId, inJunk, isDraft, onClear } = props;
  const { accountId: folderAccount, mailboxId } = useParams({ strict: false });
  const actions = useSelectionActions({ picked, folderId, folderAccount, inJunk, onClear });
  // Sammelordner und Suche mischen Ordner: Dort bleibt „Wiedervorlage“ stehen und ist nur
  // deaktiviert, wenn eine Mail sie nicht erlaubt; sonst rückten die Knöpfe daneben nach.
  const mixed = isSnoozable(mailboxId) ? (actions.toSnooze ?? []) : null;
  const a = { ...actions, toSnooze: folderId ? actions.toSnooze : mixed };
  const bar = useBarFocus(picked.length === 0, props.onLeave);
  return (
    <div ref={bar} data-selection-bar="" className="flex min-w-0 flex-col justify-center gap-1">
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
          onArchive={a.archiveForTask}
        />
      ) : null}
    </div>
  );
};
