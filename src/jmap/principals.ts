/**
 * The people and groups of the company (JMAP Sharing, RFC 9670): whom an address book can be
 * shared with, and which accounts in the session are shared mailboxes. In Stalwart a principal's
 * id is also its account id.
 */
import { type Principal, principalName } from "@/model/jmap";
import { CAPABILITIES, type JmapClient } from "./client";
import { everyObject } from "./every-object";

const USING = [CAPABILITIES.core, CAPABILITIES.principals];

export type { Principal };

export const listPrincipals = (client: JmapClient, accountId: string): Promise<Principal[]> =>
  everyObject<Principal>((calls) => client.request(calls, USING), "Principal", {
    query: { accountId },
    get: { accountId },
  });

export { principalName };
