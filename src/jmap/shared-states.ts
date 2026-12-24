/**
 * The states of accounts Stalwart's push leaves out. It subscribes a person to their own account
 * and the groups they belong to (`subscribe_push_manager` in crates/common/src/storage/state.rs,
 * `member_ids` in crates/common/src/auth/access_token.rs), not to what others merely share.
 */
import { chunk } from "@/lib/chunk";
import type { Invocation, JmapClient, Session } from "./client";

/** Mails, events and contacts, each with the folders, calendars or address books they lie in. */
const TYPES = [
  "Email",
  "Mailbox",
  "CalendarEvent",
  "Calendar",
  "ContactCard",
  "AddressBook",
] as const;

/** Per account and type; null for a kind the account does not share or the person may not use. */
export type SharedStates = Record<string, Record<string, string | null>>;

/** Stalwart's default `maxCallsInRequest`, and the least RFC 8620 §2 suggests. */
const CALLS_PER_REQUEST = 16;

/**
 * Not shared (any more), or a kind the person may not use at all: `account_error` and
 * `assert_has_jmap_permission` in Stalwart's crates/jmap/src/api/auth.rs. Both change the session.
 */
const NOT_SHARED = ["accountNotSupportedByMethod", "accountNotFound", "forbidden"];

/**
 * The accounts the push does not cover. Stalwart gives the own account and those of one's groups
 * the same capabilities, and leaves some out (sending, rules, quota) where one is no member
 * (`jmap_account_capabilities` in crates/jmap/src/api/session.rs).
 */
export const unpushedAccounts = ({ accounts }: Pick<Session, "accounts">): string[] => {
  const own = Object.values(accounts).find((account) => account.isPersonal);
  const full = Object.keys(own?.accountCapabilities ?? {});
  return Object.entries(accounts)
    .filter(([, { accountCapabilities }]) => full.some((name) => !(name in accountCapabilities)))
    .map(([id]) => id);
};

/**
 * The accounts' present states, without any object (`ids: []`). A kind `known` to be not shared is
 * left out. One request after the other: Stalwart takes only a few of an account at once.
 */
export const fetchStates = async (
  client: Pick<JmapClient, "request">,
  accountIds: string[],
  known: SharedStates = {},
): Promise<SharedStates> => {
  const calls = accountIds.flatMap((accountId) =>
    TYPES.filter((type) => known[accountId]?.[type] !== null).map((type) => ({ accountId, type })),
  );
  const answers: [accountId: string, type: string, state: string | null][] = [];
  for (const part of chunk(calls, CALLS_PER_REQUEST)) {
    const responses = await client.request(
      part.map(
        ({ accountId, type }, index): Invocation => [
          `${type}/get`,
          { accountId, ids: [], properties: ["id"] },
          String(index),
        ],
      ),
      undefined,
      NOT_SHARED,
    );
    for (const [name, result, id] of responses) {
      const { accountId, type } = part[Number(id)]!;
      answers.push([accountId, type, name === "error" ? null : String(result.state)]);
    }
  }
  return Object.fromEntries(
    accountIds.map((accountId) => [
      accountId,
      {
        ...known[accountId],
        ...Object.fromEntries(
          answers.filter(([id]) => id === accountId).map(([, type, state]) => [type, state]),
        ),
      },
    ]),
  );
};
