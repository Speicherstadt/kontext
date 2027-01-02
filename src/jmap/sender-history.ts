/** Was ein Konto mit Absendern schon hatte: frühere Mails und solche im Spam (lib/sender-history.ts). */
import { chunk } from "@/lib/chunk";
import { groupBy } from "@/lib/group-by";
import {
  earlierMailsFilter,
  type SenderAnswer,
  type SenderAsk,
  SPAM_LIMIT,
  spamFilter,
  spamSince,
} from "@/lib/sender-history";
import type { EmailSummary } from "@/model/jmap";
import type { Invocation, JmapClient } from "./client";

/** Stalwart's `maxCallsInRequest` (default 16). */
const CALLS_PER_REQUEST = 16;

const earlierCall = (ask: SenderAsk, index: number): Invocation => [
  "Email/query",
  {
    accountId: ask.accountId,
    filter: earlierMailsFilter(ask.address, ask.before, ask.junkId),
    limit: 1,
  },
  `earlier-${index}`,
];

/** Je Konto mit Spam-Ordner zwei Aufrufe für alle Absender zusammen, die ältesten Mails zuerst. */
const spamCalls = (asks: SenderAsk[]): Invocation[] =>
  [...groupBy(asks, (ask) => ask.accountId)].flatMap(([accountId, mine]) => {
    const junkId = mine[0]?.junkId;
    if (!junkId) return [];
    const addresses = [...new Set(mine.map((ask) => ask.address))];
    return [
      [
        "Email/query",
        {
          accountId,
          filter: spamFilter(addresses, junkId),
          sort: [{ property: "receivedAt", isAscending: true }],
          limit: SPAM_LIMIT,
        },
        `spam-ids-${accountId}`,
      ],
      [
        "Email/get",
        {
          accountId,
          "#ids": { resultOf: `spam-ids-${accountId}`, name: "Email/query", path: "/ids" },
          properties: ["from", "receivedAt"],
        },
        `spam-${accountId}`,
      ],
    ] satisfies Invocation[];
  });

/**
 * Je Frage, ob das Konto vor dem Datum schon eine Mail mit der Adresse hatte (ein Email/query mit
 * `limit: 1`, RFC 8621 §4.4), und seit wann eine von ihr im Spam liegt; alles in einer Anfrage, bis
 * Stalwarts Grenze erreicht ist. Eine Anfrage nach der anderen: Stalwart nimmt je Konto nur
 * `maxConcurrentRequests` (default 4) auf einmal, und der Rest der App fragt zugleich.
 */
export const senderHistory = async (
  client: JmapClient,
  asks: SenderAsk[],
): Promise<SenderAnswer[]> => {
  const answers = new Map<string, Record<string, unknown>>();
  // Die Paare zuerst: So trennt eine gerade Grenze nie ein Email/get von seiner Abfrage.
  const calls = [...spamCalls(asks), ...asks.map(earlierCall)];
  for (const part of chunk(calls, CALLS_PER_REQUEST))
    for (const [, args, id] of await client.request(part)) answers.set(id, args);
  return asks.map((ask, index) => ({
    earlier: ((answers.get(`earlier-${index}`)?.ids as string[] | undefined) ?? []).length > 0,
    spamSince: spamSince(
      (answers.get(`spam-${ask.accountId}`)?.list as EmailSummary[] | undefined) ?? [],
      ask.address,
    ),
  }));
};
