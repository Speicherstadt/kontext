/** Symbol und Zahl eines Ordners, gleich im Baum (mail-sidebar-nav.tsx) und in den Treffern (folder-hits.tsx). */
import {
  AlarmClock,
  Archive,
  CalendarClock,
  File,
  Folder,
  Inbox,
  type LucideIcon,
  Send,
  ShieldAlert,
  Trash2,
} from "lucide-react";
import type { Mailbox } from "@/jmap/types";

const ROLE_ICONS: Record<string, LucideIcon> = {
  inbox: Inbox,
  snoozed: AlarmClock,
  drafts: File,
  scheduled: CalendarClock,
  sent: Send,
  archive: Archive,
  junk: ShieldAlert,
  trash: Trash2,
};

const WAITING = new Set(["drafts", "snoozed", "scheduled"]);
const UNCOUNTED = new Set(["flagged", "sent", "archive", "trash"]);

/** Entwürfe, Wiedervorlage und Geplant: Hier zählt, was wartet, und abgelegt wird nichts. */
export const holdsWaiting = (box: Mailbox) => WAITING.has(box.role ?? "");

export const folderIcon = (box: Mailbox): LucideIcon => ROLE_ICONS[box.role ?? ""] ?? Folder;

/** Was wartet, sonst die Ungelesenen; Gesendet, Archiv und Papierkorb zählen nicht. */
export const boxCount = (box: Mailbox): number =>
  UNCOUNTED.has(box.role ?? "") ? 0 : holdsWaiting(box) ? box.totalEmails : box.unreadEmails;
