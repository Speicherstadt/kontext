/** Hinweis „Erster Kontakt“: whether an account had mail with a sender before (lib/first-contact.ts). */
import { chunk } from "@/lib/chunk";
import { earlierMailsFilter, type FirstContactAsk } from "@/lib/first-contact";
import type { Invocation, JmapClient } from "./client";

/** Stalwart's `maxCallsInRequest` (default 16): one Email/query per sender. */
const CALLS_PER_REQUEST = 16;

/**
 * For each question whether the account has a mail with the address before the date: one
 * Email/query with `limit: 1` each (RFC 8621 §4.4), all in one request up to Stalwart's limit.
 */
export const haveEarlierMails = async (
  client: JmapClient,
  asks: FirstContactAsk[],
): Promise<boolean[]> => {
  const answers = await Promise.all(
    chunk(asks, CALLS_PER_REQUEST).map((part) =>
      client.request(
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
      ),
    ),
  );
  return answers.flat().map(([, args]) => ((args.ids as string[] | undefined) ?? []).length > 0);
};
