/**
 * Die Sammelordner über alle Postfächer, als Tabelle von Filtern: Jeder Eintrag sagt, welche Mails
 * eines Postfachs dazugehören – die einer JMAP-Rolle (RFC 8621, `Mailbox/role`) wie `inbox` und
 * `sent`, oder die einer Bedingung wie `$flagged` oder der Zuweisung (lib/assignment.ts) –, wie
 * die Seitenleiste zählt und ab wie vielen Postfächern er erscheint. Seitenleiste, Route
 * (`/mail/all/<id>`) und Liste lesen nur diese Tabelle; ein weiterer Sammelordner ist ein Eintrag.
 * „Markiert“ je Postfach (`/mail/<Konto>/flagged`) ist „Alle Markierten“ mit nur einem Postfach.
 */
import {
  AlarmClock,
  CalendarClock,
  Flag,
  Layers,
  type LucideIcon,
  Send,
  UserCheck,
} from "lucide-react";
import type { JmapClient } from "@/jmap/client";
import { countEmails, type EmailFilter } from "@/jmap/mail";
import type { Mailbox } from "@/jmap/types";
import { assignmentConditions } from "@/lib/assignment";
import type { MailAccount } from "@/lib/mail-accounts";
import { excludeTrash } from "@/lib/mail-search";
import { findRole, type MailboxRole } from "@/lib/mailboxes";
import { m } from "@/paraglide/messages";

/** Was die Tabelle über ein Postfach wissen muss. */
export type FolderContext = {
  account: MailAccount;
  mailboxes: Mailbox[];
  /** Die angemeldete Person (ihre Konto-ID), für „Alle mir zugewiesenen“. */
  me: string | undefined;
};

/** Die Abfrage in einem Postfach; `box`, wenn es ein Ordner ist (für seine Zähler). */
export type FolderQuery = { filter: EmailFilter; box?: Mailbox };

/**
 * Der Zähler in der Seitenleiste: die Ungelesenen oder alle Mails der Ordner (aus `Mailbox/get`),
 * die Treffer der Bedingung (eine Abfrage je Postfach) oder keiner.
 */
export type CountRule = "unread" | "total" | "matches" | "none";

export type CombinedFolder = {
  /** Steht in der Adresse: `/mail/all/<id>`; bei einer Rolle die Rolle. */
  id: string;
  title: () => string;
  icon: LucideIcon;
  /** Die Abfrage in einem Postfach; ohne Abfrage gehört es nicht dazu. */
  query: (context: FolderContext) => FolderQuery | undefined;
  count: CountRule;
  /** Ab so vielen beitragenden Postfächern steht er in der Seitenleiste. */
  shownFrom: number;
  /**
   * Steht dort nur, solange in einem anderen Postfach etwas liegt (das ist eingeklappt), dann auch
   * bei nur einem, oder solange er offen ist.
   */
  whileWaiting?: boolean;
  /** Bietet den Filter „Ungelesen“ und nennt die Ungelesenen über der Liste, wie der Posteingang. */
  unreadFilter?: boolean;
  /** Was aus der Wiedervorlage zurück ist, steht oben, wie im einzelnen Posteingang. */
  pinsResurfaced?: boolean;
  /** Die Zeilen nennen den Empfänger statt des Absenders, wie im einzelnen Gesendet. */
  showsRecipient?: boolean;
  /** Die Zeilen nennen den Ordner, weil die Mails in verschiedenen liegen. */
  showsFolder?: boolean;
  /** Geordnet danach, wann jede Mail zurückkommt, wie im einzelnen Ordner Wiedervorlage. */
  bySnooze?: boolean;
  /** Geordnet danach, wann jede Mail rausgeht, wie im einzelnen Ordner Geplant. */
  bySendTime?: boolean;
  /** Zeigt bei Mails, die der Server noch hält („Später senden“), ihre Zeit, wie im einzelnen Gesendet. */
  showsHeld?: boolean;
  /** Nur mir zugewiesene Mails: Die Zeilen heben das dann nicht einzeln hervor. */
  allMine?: boolean;
  empty?: () => string;
};

/** Der Ordner mit dieser Rolle. */
const inRole =
  (role: MailboxRole) =>
  ({ mailboxes }: FolderContext): FolderQuery | undefined => {
    const box = findRole(mailboxes, role);
    return box ? { filter: { mailboxId: box.id }, box } : undefined;
  };

/** Die Mails des ganzen Postfachs, die die Bedingungen erfüllen, ohne Papierkorb und Spam. */
const where = (mailboxes: Mailbox[], conditions: Record<string, unknown>[]): FolderQuery => ({
  filter: {
    where: { operator: "AND", conditions: [...conditions, ...excludeTrash(mailboxes)] },
  },
});

/** Die markierten Mails eines Postfachs. */
export const flaggedQuery = (mailboxes: Mailbox[]) =>
  where(mailboxes, [{ hasKeyword: "$flagged" }]);

export const COMBINED_FOLDERS: readonly CombinedFolder[] = [
  {
    id: "inbox",
    title: m.mail_all_inboxes,
    icon: Layers,
    query: inRole("inbox"),
    count: "unread",
    shownFrom: 2,
    unreadFilter: true,
    pinsResurfaced: true,
  },
  {
    id: "assigned",
    title: m.mail_all_assigned,
    icon: UserCheck,
    // Dieselbe Regel wie der Filter „Mir zugewiesen“ im einzelnen Ordner; zugewiesen wird nur in
    // gemeinsamen Postfächern, darum genügt eins.
    query: ({ account, mailboxes, me }) =>
      me && !account.isPersonal ? where(mailboxes, assignmentConditions("mine", me)) : undefined,
    count: "matches",
    shownFrom: 1,
    showsFolder: true,
    allMine: true,
    empty: m.mail_mine_empty,
  },
  {
    id: "flagged",
    title: m.mail_all_flagged,
    icon: Flag,
    query: ({ mailboxes }) => flaggedQuery(mailboxes),
    count: "matches",
    shownFrom: 2,
    showsFolder: true,
  },
  {
    id: "snoozed",
    title: m.mail_all_snoozed,
    icon: AlarmClock,
    query: inRole("snoozed"),
    count: "total",
    shownFrom: 2,
    bySnooze: true,
    empty: m.mail_snoozed_empty,
  },
  {
    id: "scheduled",
    title: m.mail_all_scheduled,
    icon: CalendarClock,
    query: inRole("scheduled"),
    count: "total",
    shownFrom: 1,
    whileWaiting: true,
    showsRecipient: true,
    bySendTime: true,
    // Für Mitglieder, falls Kontext die Sendezeiten gerade nicht liefert.
    showsHeld: true,
    empty: m.mail_scheduled_empty,
  },
  {
    id: "sent",
    title: m.mail_all_sent,
    icon: Send,
    query: inRole("sent"),
    count: "none",
    shownFrom: 2,
    showsRecipient: true,
    showsHeld: true,
  },
];

/**
 * Der Sammelordner zur Adresse `/mail/all/<param>`; unbekannt ist es „Alle Posteingänge“, wie es
 * die Adresse früher für alles außer der Suche war.
 */
export const combinedFolder = (param: string): CombinedFolder =>
  COMBINED_FOLDERS.find((folder) => folder.id === param) ?? COMBINED_FOLDERS[0]!;

/**
 * „Markiert“ in jedem Postfach: die markierten Mails aus allen seinen Ordnern. Kein Ordner, denn
 * `$flagged` ist ein Schlüsselwort (RFC 8621, 4.1.1).
 */
export const FLAGGED: CombinedFolder = { ...combinedFolder("flagged"), title: m.mail_flagged };

export type CombinedSource = FolderQuery & { account: MailAccount };

/** Was jedes Postfach zum Sammelordner beiträgt, in der Reihenfolge der Postfächer. */
export const combinedSources = (
  folder: CombinedFolder,
  accounts: MailAccount[],
  mailboxes: Record<string, Mailbox[] | undefined>,
  me: string | undefined,
): CombinedSource[] =>
  accounts.flatMap((account) => {
    const list = mailboxes[account.id];
    const query = list ? folder.query({ account, mailboxes: list, me }) : undefined;
    return query ? [{ ...query, account }] : [];
  });

/** Ob der Sammelordner in der Seitenleiste steht; `active`: der offene. */
export const isListed = (
  folder: CombinedFolder,
  sources: CombinedSource[],
  active: string | undefined,
): boolean =>
  folder.whileWaiting
    ? folder.id === active ||
      sources.some(({ account, box }) => !account.isPersonal && (box?.totalEmails ?? 0) > 0)
    : sources.length >= folder.shownFrom;

/**
 * Zählt die Treffer einer Bedingung in einem Postfach. Der Schlüssel beginnt mit dem Konto: Ein Push
 * für das Konto zählt neu.
 */
export const matchCount = (client: JmapClient, accountId: string, filter: EmailFilter) => ({
  queryKey: [accountId, "count", filter],
  queryFn: () => countEmails(client, accountId, filter),
});

/** Der Zähler aus den Ordnern; bei „matches“ zählt die Seitenleiste selbst. */
export const folderCount = (folder: CombinedFolder, sources: CombinedSource[]): number =>
  sources.reduce(
    (sum, { box }) =>
      sum +
      (folder.count === "unread"
        ? (box?.unreadEmails ?? 0)
        : folder.count === "total"
          ? (box?.totalEmails ?? 0)
          : 0),
    0,
  );
