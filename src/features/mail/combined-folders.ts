/**
 * Die Sammelordner über alle Postfächer, je JMAP-Rolle (RFC 8621, `Mailbox/role`): „Alle
 * Posteingänge“ unter `/mail/all/inbox`, „Alle Gesendet“ unter `/mail/all/sent`. Ein weiterer,
 * etwa die Entwürfe, ist ein Eintrag mehr in dieser Liste; Seitenleiste, Route und Liste lesen sie.
 */
import { Layers, type LucideIcon, Send } from "lucide-react";
import type { MailboxRole } from "@/lib/mailboxes";
import { m } from "@/paraglide/messages";

export type CombinedFolder = {
  role: MailboxRole;
  title: () => string;
  icon: LucideIcon;
  /** Zählt Ungelesene und bietet den Filter „Ungelesen“, wie der einzelne Ordner dieser Rolle. */
  countsUnread: boolean;
  /** Was aus der Wiedervorlage zurück ist, steht oben, wie im einzelnen Posteingang. */
  pinsResurfaced: boolean;
  /** Die Zeilen nennen den Empfänger statt des Absenders, wie im einzelnen Gesendet. */
  showsRecipient: boolean;
};

export const COMBINED_FOLDERS: readonly CombinedFolder[] = [
  {
    role: "inbox",
    title: m.mail_all_inboxes,
    icon: Layers,
    countsUnread: true,
    pinsResurfaced: true,
    showsRecipient: false,
  },
  {
    role: "sent",
    title: m.mail_all_sent,
    icon: Send,
    countsUnread: false,
    pinsResurfaced: false,
    showsRecipient: true,
  },
];

/**
 * Der Sammelordner zur Adresse `/mail/all/<param>`; unbekannt ist es „Alle Posteingänge“, wie es
 * die Adresse früher für alles außer der Suche war.
 */
export const combinedFolder = (param: string): CombinedFolder =>
  COMBINED_FOLDERS.find((folder) => folder.role === param) ?? COMBINED_FOLDERS[0]!;
