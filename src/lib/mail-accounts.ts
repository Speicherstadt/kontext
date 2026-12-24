/** The mail accounts a user sees, and how the app names them. */
import type { Account } from "@/model/jmap";
import { m } from "@/paraglide/messages";

/**
 * A mail account and what it is for the user: the own mailbox, a shared one like info@ (a group
 * they belong to), or the mailbox of a former colleague handed over to them.
 */
export type MailAccount = Account & {
  kind: "own" | "shared" | "handedOver";
  /**
   * Ob man hier ganz oben Ordner anlegen darf (`mayCreateTopLevelMailbox` der Sitzung); fehlt es,
   * gilt es als erlaubt, der Server prüft ohnehin.
   */
  mayCreateTopLevel?: boolean;
};

/** Says whose mailbox this is, for every mailbox but the own one. */
export const mailboxNotice = (account: MailAccount): string | undefined =>
  account.kind === "shared"
    ? m.mail_shared_mailbox({ address: account.name })
    : account.kind === "handedOver"
      ? m.mail_handed_over_mailbox({ address: account.name })
      : undefined;

const RANK = { own: 0, shared: 1, handedOver: 2 };

/**
 * Das eigene Postfach zuerst, dann die übrigen in der gewählten Reihenfolge (`order`, Konto-IDs).
 * Was darin fehlt, etwa ein neues Postfach, folgt dahinter: gemeinsame vor übergebenen, je nach Namen.
 */
export const sortMailAccounts = (accounts: MailAccount[], order: string[]): MailAccount[] => {
  const place = ({ id, kind }: MailAccount) =>
    kind === "own" ? -1 : order.includes(id) ? order.indexOf(id) : order.length;
  return [...accounts].sort(
    (a, b) => place(a) - place(b) || RANK[a.kind] - RANK[b.kind] || a.name.localeCompare(b.name),
  );
};
