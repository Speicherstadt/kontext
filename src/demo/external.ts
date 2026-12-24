/**
 * Jonas' weiteres Postfach in der Demo (dev/seed-external.ts), wie der Kontext-Server antwortet
 * (server/external/routes.ts): die Liste, „Jetzt abrufen“ und Senden als diese Adresse. Dahinter
 * steht kein Anbieter: Abrufen bringt nichts Neues, eine darüber gesendete Mail geht nirgendwohin,
 * wie alles nach draußen in der Demo; sie liegt danach unter Gesendet wie beim Server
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
  // Nicht nur sein Name: Von fremder Adresse warnte der als der eines Kollegen (colleague-name.ts).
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

/** Der Entwurf aus Entwürfe nach Gesendet, kein Entwurf mehr. */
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

/** Die Antwort auf eine Anfrage zu den weiteren Postfächern, null für jeden anderen Pfad. */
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
