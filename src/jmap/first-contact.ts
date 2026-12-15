/** Hinweis „Erster Kontakt“: whether an account had mail with a sender before (lib/first-contact.ts). */
import { chunk } from "@/lib/chunk";
import { earlierMailsFilter, type FirstContactAsk } from "@/lib/first-contact";
import type { Invocation, JmapClient } from "./client";

/** Stalwart's `maxCallsInRequest` (default 16): one Email/query per sender. */
const CALLS_PER_REQUEST = 16;

/**
 * For each question whether the account has a mail with the address before the date: one
 * Email/query with `limit: 1` each (RFC 8621 §4.4), up to Stalwart's limit per request. One
 * request after the other: Stalwart takes only `maxConcurrentRequests` (default 4) of an account
 * at once, and the rest of the app asks at the same time.
 */
export const haveEarlierMails = async (
  client: JmapClient,
  asks: FirstContactAsk[],
): Promise<boolean[]> => {
  const answers: boolean[] = [];
  for (const part of chunk(asks, CALLS_PER_REQUEST)) {
    const responses = await client.request(
      part.map(
        (ask, index): Invocation => [
          "Email/query",
          {
            accountId: ask.accountId,
            filter: earlierMailsFilter(ask.address, ask.before, ask.junkId),
            limit: 1,
          },
          String(index),
        ],
      ),
    );
    answers.push(
      ...responses.map(([, args]) => ((args.ids as string[] | undefined) ?? []).length > 0),
    );
  }
  return answers;
};
