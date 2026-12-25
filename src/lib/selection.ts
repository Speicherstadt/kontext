/**
 * Several mails chosen in a list, as in Gmail: one by one, a range with Shift, all at once. A
 * mail is known by account and id, since "Alle Posteingänge" and the search mix mailboxes. Pure.
 */
import type { EmailSummary, Mailbox } from "@/model/jmap";
import type { Category } from "./categories";
import { lookup } from "./lookup";

export type Picked = { accountId: string; email: EmailSummary };

export const pickKey = (accountId: string, emailId: string): string => `${accountId}/${emailId}`;

export const toggleKey = (selected: Set<string>, key: string): Set<string> => {
  const next = new Set(selected);
  if (next.has(key)) next.delete(key);
  else next.add(key);
  return next;
};

/** Shift: everything between the anchor (`rangeStart`) and this one, in list order, added. */
export const addRange = (
  selected: Set<string>,
  order: string[],
  anchor: string | undefined,
  key: string,
): Set<string> => {
  const from = anchor ? order.indexOf(anchor) : -1;
  const to = order.indexOf(key);
  if (from < 0 || to < 0) return toggleKey(selected, key);
  const [low, high] = from < to ? [from, to] : [to, from];
  return new Set([...selected, ...order.slice(low, high + 1)]);
};

/** The mail last clicked, picked or opened, and the one that was open then. */
export type Anchor = { key: string; open: string | undefined };

/**
 * Where a Shift-range begins: at the mail last clicked, be it picked or opened. A mail opened since
 * the last pick comes first; one that left the list is passed over.
 */
export const rangeStart = (
  order: string[],
  last: Anchor | undefined,
  open: string | undefined,
): string | undefined =>
  (last?.open === open ? [last?.key, open] : [open, last?.key]).find(
    (key) => key !== undefined && order.includes(key),
  );

export type RowClick = "open" | "toggle" | "range";

/**
 * What a click on a mail's line does. Shift and Ctrl/⌘ pick instead of opening, as in Outlook
 * and a file manager. On phones and tablets, while picking, a tap anywhere on the line picks, as
 * in Gmail's app: the box alone is a small target there. The desktop keeps opening, as Gmail does: list and
 * pane side by side show what is picked, and the box has a column of its own.
 */
export const rowClick = ({
  shift,
  ctrl,
  picking,
  touch,
}: {
  shift: boolean;
  ctrl: boolean;
  picking: boolean;
  touch: boolean;
}): RowClick => (shift ? "range" : ctrl || (picking && touch) ? "toggle" : "open");

/** Only what is still in the list (after moving, a new page, another filter). */
export const keepListed = (selected: Set<string>, order: string[]): Set<string> => {
  const listed = new Set(order);
  const kept = [...selected].filter((key) => listed.has(key));
  return kept.length === selected.size ? selected : new Set(kept);
};

export type Group = { accountId: string; from: string; emails: EmailSummary[] };

/**
 * The picked mails by account and the folder they are taken out of: the open folder where they
 * lie in it, otherwise their own (a search mixes folders).
 */
export const groupsOf = (picked: Picked[], folderId?: string): Group[] => {
  const groups = new Map<string, Group>();
  for (const { accountId, email } of picked) {
    const from =
      folderId && email.mailboxIds[folderId] ? folderId : (Object.keys(email.mailboxIds)[0] ?? "");
    const key = `${accountId}/${from}`;
    const group = groups.get(key) ?? { accountId, from, emails: [] };
    group.emails.push(email);
    groups.set(key, group);
  }
  return [...groups.values()];
};

/** "Gelesen" while one of them is unread, otherwise "Ungelesen". */
export const marksRead = (picked: Picked[]): boolean =>
  picked.some(({ email }) => !email.keywords.$seen);

/** "Markieren" unless all of them are flagged already. */
export const marksFlagged = (picked: Picked[]): boolean =>
  !picked.every(({ email }) => email.keywords.$flagged);

/** Whether all, some or none of the picked mails have the category. */
export const categoryState = (picked: Picked[], category: Category): "all" | "some" | "none" => {
  const count = picked.filter(({ email }) => lookup(email.keywords, category.keyword)).length;
  return count === 0 ? "none" : count === picked.length ? "all" : "some";
};

/** The one account of a selection, or null when it spans several. */
export const singleAccount = (picked: Picked[]): string | null => {
  const accounts = new Set(picked.map(({ accountId }) => accountId));
  return accounts.size === 1 ? [...accounts][0]! : null;
};

/** Folders whose mails cannot be put on Wiedervorlage: they do not come back to an inbox. */
const NOT_SNOOZABLE = new Set(["drafts", "scheduled", "sent"]);

type SnoozeTarget = { accountId: string; ids: string[]; from: string };

/** Was über den offenen Ordner zu wissen ist; bei einem Sammelordner nur seine Rolle. */
export type OpenFolder = { role: string | null; myRights?: Mailbox["myRights"] };

const allowsSnooze = (folder: OpenFolder | undefined) =>
  folder !== undefined &&
  !NOT_SNOOZABLE.has(folder.role ?? "") &&
  folder.myRights?.mayRemoveItems !== false;

/**
 * Ob eine der gewählten Mails in „Geplant“ liegt: Von dort führt nur „Nicht senden“ oder das Löschen
 * weg, sonst ginge sie aus einem anderen Ordner raus (mail-core/actions.ts).
 */
export const anyScheduled = (
  groups: Group[],
  mailboxes: Record<string, Mailbox[] | undefined>,
): boolean =>
  groups.some(({ accountId, from }) =>
    mailboxes[accountId]?.some((mailbox) => mailbox.id === from && mailbox.role === "scheduled"),
  );

/**
 * The picked mails to put on Wiedervorlage, per account and folder, or null when one of the
 * folders does not allow it (drafts, scheduled, sent, or a shared folder only to read): then the whole
 * selection is left alone rather than only a part of it.
 */
export const snoozeTargets = (
  groups: Group[],
  mailboxes: Record<string, Mailbox[] | undefined>,
): SnoozeTarget[] | null => {
  const allowed = groups.every(({ accountId, from }) =>
    allowsSnooze(mailboxes[accountId]?.find((mailbox) => mailbox.id === from)),
  );
  return allowed && groups.length
    ? groups.map(({ accountId, from, emails }) => ({
        accountId,
        from,
        ids: emails.map((email) => email.id),
      }))
    : null;
};

/**
 * „Wiedervorlage“ in der Auswahlleiste: Der offene Ordner entscheidet, ob der Knopf da ist, nicht die
 * Auswahl; ohne Ziele ist er nur deaktiviert. Sonst rückten die Knöpfe daneben mit der ersten Mail.
 */
export const snoozeInBar = (
  targets: SnoozeTarget[] | null,
  folder: OpenFolder | undefined,
): SnoozeTarget[] | null => (!folder ? targets : allowsSnooze(folder) ? (targets ?? []) : null);
