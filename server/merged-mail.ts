/**
 * Sucht eine Mail, die es unter ihrer gemerkten Kennung nicht mehr gibt: Hat Stalwart ihre
 * Unterhaltung mit einer anderen zusammengelegt, hat sie eine neue (src/lib/mail-id.ts).
 */
import { isStalwartId, lastingId } from "../src/lib/mail-id";

/** JMAP-Aufrufe; ein Fehler einer Methode kommt als undefined. */
type Call = <T>(calls: unknown[]) => Promise<(T | undefined)[]>;

/** So viele Mails auf einmal; Stalwart gibt höchstens 500 her (`maxObjectsInGet`). */
const PAGE = 100;

type Page<Mail> = {
  ids?: string[];
  /** Die Grenze des Servers, wenn sie kleiner ist als die verlangte (RFC 8620 §5.5). */
  limit?: number;
  list?: Mail[];
};

/**
 * Die Mail unter ihrer jetzigen Kennung, gesucht unter denen, auf die `filter` passt. Weiter geht es
 * ab der letzten Mail (`anchor`), nicht ab einer Stelle: Wandert dazwischen eine Mail hinaus, würde
 * sonst eine übersprungen. Wirft bei einem Fehler, damit die Zeit gemerkt bleibt.
 */
export const findMerged = async <Mail extends { id: string }>(
  call: Call,
  mail: { accountId: string; emailId: string },
  filter: Record<string, string>,
  properties: string[],
  anchor?: string,
): Promise<Mail | undefined> => {
  const { accountId, emailId } = mail;
  if (!isStalwartId(emailId)) return undefined;
  const from = anchor && { anchor, anchorOffset: 1 };
  const ids = { resultOf: "q", name: "Email/query", path: "/ids" };
  const [page, got] = await call<Page<Mail>>([
    ["Email/query", { accountId, filter, limit: PAGE, ...from }, "q"],
    ["Email/get", { accountId, "#ids": ids, properties }, "e"],
  ]);
  if (!page?.ids || !got?.list) throw new Error("Suche nach der Mail gescheitert");
  const idNow = page.ids.find((id) => lastingId(id) === lastingId(emailId));
  const found = got.list.find(({ id }) => id === idNow);
  // Zwischen beiden Aufrufen noch einmal zusammengelegt: nicht weg, nur gerade nicht lesbar.
  if (idNow && !found) throw new Error("Mail gerade nicht lesbar");
  const isLast = page.ids.length < (page.limit ?? PAGE);
  return found || isLast ? found : findMerged(call, mail, filter, properties, page.ids.at(-1));
};
