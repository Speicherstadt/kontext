import { assertSetOk } from "../src/jmap/client";
import { address, jmapAs } from "./helpers";

type Client = ReturnType<typeof jmapAs>;
type Planned = { accountId: string; emailId: string; subject: string };

/** Alle Mails mit diesem Betreff in ihrer jetzigen Gestalt; `Re:` davor zählt mit. */
const idsIn = async (client: Client, { accountId, subject }: Planned, folder: string) => {
  const { ids } = await client.call<{ ids: string[] }>("Email/query", {
    accountId,
    filter: { inMailbox: folder },
  });
  const { list } = await client.call<{ list: { id: string; subject: string | null }[] }>(
    "Email/get",
    { accountId, ids, properties: ["subject"] },
  );
  return list.filter((mail) => mail.subject?.includes(subject)).map(({ id }) => id);
};

type How = {
  /** Die Rolle des Ordners, in dem die Mail liegt. */
  role?: string;
  /** Von wem die Mail kommt, die das Zusammenlegen auslöst. */
  from?: string;
};

/**
 * Lässt Stalwart die Unterhaltung einer Mail mit einer anderen zusammenlegen und gibt ihre neue
 * Kennung zurück. Zwei Mails gleichen Betreffs bilden schon eine Unterhaltung, dann trifft eine
 * Antwort ein, die sich auf beide und auf die Mail bezieht: Stalwart behält die Unterhaltung mit den
 * meisten Mails, auf die sie sich bezieht (crates/email/src/message/ingest.rs, `ThreadMerge`) und
 * gibt der Mail eine neue Kennung (crates/services/src/task_manager/tasks/merge_threads.rs).
 */
export const mergeThread = async (
  user: string,
  mail: Planned,
  { role = "scheduled", from = "erika@example.test" }: How = {},
): Promise<string> => {
  const client = jmapAs(user);
  const { accountId, emailId, subject } = mail;
  const { list: boxes } = await client.call<{ list: { id: string; role: string | null }[] }>(
    "Mailbox/get",
    { accountId, properties: ["role"] },
  );
  const folder = (name: string) => boxes.find((box) => box.role === name)!.id;
  const { list } = await client.call<{ list: { messageId: string[] }[] }>("Email/get", {
    accountId,
    ids: [emailId],
    properties: ["messageId"],
  });
  const other = `${emailId}.${Date.now()}@example.test`;
  const receive = async (id: string, references: string[]) => {
    const result = await client.call("Email/set", {
      accountId,
      create: {
        m: {
          mailboxIds: { [folder("inbox")]: true },
          from: [{ email: from }],
          to: [{ email: address(user) }],
          subject: `Re: ${subject}`,
          messageId: [`${id}.${other}`],
          ...(references.length && { references }),
          bodyValues: { b: { value: "Gehört dazu." } },
          textBody: [{ partId: "b", type: "text/plain" }],
        },
      },
    });
    assertSetOk(result, "Email/set");
  };
  await receive("eins", []);
  await receive("zwei", [`eins.${other}`]);
  await receive("drei", [`eins.${other}`, `zwei.${other}`, list[0]!.messageId[0]!]);
  // Das Zusammenlegen läuft auf dem Server als eigene Aufgabe.
  for (const _ of Array.from({ length: 40 })) {
    const [id] = await idsIn(client, mail, folder(role));
    if (id && id !== emailId) return id;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error("Stalwart hat die Unterhaltung nicht zusammengelegt");
};
