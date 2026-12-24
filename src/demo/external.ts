/**
 * Jonas's other mailbox in the demo (dev/seed-external.ts), as the Kontext server answers for it
 * (server/external/routes.ts): the list, "Jetzt abrufen" and sending as its address. There is no
 * provider behind it: fetching brings nothing new, and a mail sent through it goes nowhere, as
 * everything outside the company in the demo; it is filed under Sent as the server files it
 * (server/external/send.ts).
 */
import { EXTERNAL_ADDRESS, EXTERNAL_OWNER } from "../../dev/seed-external";
import type { ExternalAccount } from "../external-accounts/api";
import { changed } from "./methods";
import { json } from "./respond";
import type { Store } from "./store";

const ID = "freemail";

const account = (store: Store): ExternalAccount => ({
  id: ID,
  accountId: EXTERNAL_OWNER,
  email: EXTERNAL_ADDRESS,
  // Not his name alone: from an outside address that would warn as a colleague's (colleague-name.ts).
  name: "Jonas (privat)",
  provider: "other",
  imapHost: "imap.freemail.test",
  imapPort: 993,
  smtpHost: "smtp.freemail.test",
  smtpPort: 465,
  login: EXTERNAL_ADDRESS,
  target: "inbox",
  allFolders: false,
  folderId: null,
  status: "active",
  counts: { imported: 2, added: 0, failed: 0 },
  lastRunAt: new Date(store.externalRunAt).toISOString(),
  lastError: null,
});

/** The draft out of Drafts into Sent, no longer a draft. */
const fileAsSent = async (store: Store, request: Request) => {
  const {
    emailId = "",
    draftsId = "",
    sentId = "",
  } = (await request.json()) as Record<string, string | undefined>;
  const draft = store.emails.get(emailId);
  if (!draft || draft.accountId !== EXTERNAL_OWNER) return json({ error: "Unbekannte Mail" }, 404);
  const { [draftsId]: _drafts, ...mailboxIds } = draft.mailboxIds;
  const { $draft: _draft, ...keywords } = draft.keywords;
  store.emails.set(emailId, {
    ...draft,
    mailboxIds: { ...mailboxIds, [sentId]: true },
    keywords,
  });
  changed(store);
  return json({ ok: true, refused: [] });
};

/** The answer to a request for the other mailboxes, or null for any other path. */
export const handleExternal = (
  store: Store,
  request: Request,
  route: string,
): Promise<Response> | Response | null => {
  if (route === "GET /api/external-accounts")
    return json(store.user === EXTERNAL_OWNER ? [account(store)] : []);
  if (store.user !== EXTERNAL_OWNER) return null;
  if (route === `POST /api/external-accounts/${ID}/run`) {
    store.externalRunAt = Date.now();
    return json({ ok: true });
  }
  if (route === `POST /api/external-accounts/${ID}/send`) return fileAsSent(store, request);
  return null;
};
