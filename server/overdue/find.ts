/** Liest mit der Anmeldung eines Mitglieds, welche Mails eines Postfachs neu überfällig sind. */
import { assignmentConditions } from "../../src/lib/assignment";
import { groupBy } from "../../src/lib/group-by";
import { AUTOMATIC_HEADERS, type OverdueMail, overdueIn } from "../../src/lib/overdue";
import type { UserJmap } from "../external/user-jmap";
import { chunks } from "../migration/pim";

const USING = [
  "urn:ietf:params:jmap:core",
  "urn:ietf:params:jmap:mail",
  "urn:ietf:params:jmap:metadata",
];

/** Mehr liest ein Durchgang nicht: Beim Einschalten können Tausende alte offen sein. */
export const MOST = 500;
/** Unterhaltungen je Anfrage, und Mails je `Email/get` (Stalwart nimmt höchstens 500). */
const THREADS = 100;
const MAILS = 400;

export type Found = OverdueMail & {
  threadId: string;
  subject: string | null;
  from: { name: string | null; email: string }[] | null;
};

type Answer = { ids?: string[]; list?: unknown[] };

/** Der Teil einer Antwort, ohne den nichts zu sagen ist: Dann bleibt alles für das nächste Mal. */
const needed = <T>(value: T | undefined): T => {
  if (value === undefined) throw new Error("Postfach nicht lesbar");
  return value;
};

type Ask = (calls: unknown[]) => Promise<(Answer | undefined)[]>;

const BASE = ["threadId", "mailboxIds", "keywords", "receivedAt", "metadata"];

const getMails = async (ask: Ask, accountId: string, ids: string[], properties: string[]) => {
  const parts: Found[][] = [];
  for (const part of chunks(ids, MAILS)) {
    const [got] = await ask([["Email/get", { accountId, ids: part, properties }, "g"]]);
    parts.push(needed(got?.list) as Found[]);
  }
  return parts.flat();
};

/** Alle Mails der Unterhaltungen; von ihnen zählt nur, ob sie eine gefundene erledigen. */
const getConversations = async (ask: Ask, accountId: string, threadIds: string[]) => {
  const parts: Found[][] = [];
  for (const ids of chunks(threadIds, THREADS)) {
    const [threads] = await ask([["Thread/get", { accountId, ids }, "t"]]);
    const list = needed(threads?.list) as { emailIds: string[] }[];
    const emailIds = list.flatMap((thread) => thread.emailIds);
    parts.push(await getMails(ask, accountId, emailIds, BASE));
  }
  return [...groupBy(parts.flat(), (mail) => mail.threadId).values()];
};

const foldersOf = async (ask: Ask, accountId: string) => {
  const [inboxes, sents] = await ask([
    ["Mailbox/query", { accountId, filter: { role: "inbox" } }, "i"],
    ["Mailbox/query", { accountId, filter: { role: "sent" } }, "s"],
  ]);
  const [inbox, sent] = [needed(inboxes?.ids)[0], needed(sents?.ids)[0]];
  if (!inbox) throw new Error("Kein Posteingang");
  return { inbox, sent };
};

/** Die Mails, die zwischen `after` und `before` kamen und offen sind; `more`: es sind noch mehr. */
export const findOverdue = async (
  call: UserJmap["call"],
  accountId: string,
  after: string | null,
  before: Date,
): Promise<{ mails: Found[]; more: boolean }> => {
  const ask: Ask = (calls) => call<Answer>(calls, USING);
  const folders = await foldersOf(ask, accountId);
  const conditions = [
    { inMailbox: folders.inbox },
    { before: before.toISOString() },
    ...(after ? [{ after }] : []),
    { notKeyword: "$answered" },
    ...assignmentConditions("open", ""),
  ];
  const filter = { operator: "AND", conditions };
  const sort = [{ property: "receivedAt", isAscending: false }];
  const [query] = await ask([["Email/query", { accountId, filter, sort, limit: MOST }, "q"]]);
  const ids = needed(query?.ids);
  const properties = [...BASE, "subject", "from", ...AUTOMATIC_HEADERS];
  const found = await getMails(ask, accountId, ids, properties);
  // Ein Newsletter fällt schon hier weg; die übrigen erledigt vielleicht ihre Unterhaltung.
  const open = found.filter((mail) => overdueIn([mail], folders, before).length > 0);
  const threadIds = [...new Set(open.map((mail) => mail.threadId))];
  const conversations = await getConversations(ask, accountId, threadIds);
  const still = new Set(
    conversations.flatMap((thread) => overdueIn(thread, folders, before)).map(({ id }) => id),
  );
  return { mails: open.filter(({ id }) => still.has(id)), more: ids.length === MOST };
};
