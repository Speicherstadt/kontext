/** The search parameters of the mail route (src/routes/_app/mail.$accountId.$mailboxId.tsx). */
import { z } from "@/lib/zod";

export const mailSearchSchema = z.object({
  /** The open mail. */
  email: z.string().optional().catch(undefined),
  /** A combined folder such as "Alle Posteingänge" (`/mail/all/inbox`): the account of the open mail. */
  account: z.string().optional().catch(undefined),
  /**
   * Composer: a new mail, an answer to / forward of the open mail (also as an .eml file), or the
   * open draft.
   */
  compose: z
    .enum(["new", "reply", "replyAll", "forward", "forwardEml", "draft"])
    .optional()
    .catch(undefined),
  /**
   * Composer: die beantwortete oder weitergeleitete Mail, wenn es nicht die offene ist (eine Karte
   * der Unterhaltung, ihre neueste); die offene bleibt in der Liste gewählt.
   */
  source: z.string().optional().catch(undefined),
  /** "Als Anhang weiterleiten" of several picked mails: their ids, comma-separated. */
  emails: z.string().optional().catch(undefined),
  /** Prefilled recipient for a new mail, e.g. from the contacts or a mailto: link. */
  to: z.string().optional().catch(undefined),
  /** More of a mailto: link (src/routes/_app/compose.tsx). */
  cc: z.string().optional().catch(undefined),
  subject: z.string().optional().catch(undefined),
  body: z.string().optional().catch(undefined),
  /** Something another app shared with Kontext, kept by the service worker. */
  shared: z.string().optional().catch(undefined),
  /** The search text on `/mail/all/search` (src/lib/mail-search.ts). */
  q: z.string().optional().catch(undefined),
  unread: z.boolean().optional().catch(undefined),
  /** In a shared mailbox: only the open mails given to me, or all open ones (lib/assignment.ts). */
  assigned: z.enum(["mine", "open"]).optional().catch(undefined),
  /** Phone only: the folder list as its own screen. */
  folders: z.boolean().optional().catch(undefined),
});

export type MailSearch = z.infer<typeof mailSearchSchema>;

/** Welche Ansicht am Handy den Bildschirm füllt; am Desktop stehen sie nebeneinander. */
export const mailScreen = (search: MailSearch): "folders" | "compose" | "reader" | "list" =>
  search.folders ? "folders" : search.compose ? "compose" : search.email ? "reader" : "list";

const ANSWERS = new Set<MailSearch["compose"]>(["reply", "replyAll", "forward"]);

/**
 * Die Mail, mit der der Composer arbeitet: beim Antworten und Weiterleiten `source`, wenn gesetzt,
 * sonst die offene (auch ein Entwurf oder eine .eml); keine für eine neue.
 */
export const composeSource = (search: Pick<MailSearch, "compose" | "email" | "source">) => {
  if (search.compose === "new") return undefined;
  return ANSWERS.has(search.compose) ? (search.source ?? search.email) : search.email;
};
