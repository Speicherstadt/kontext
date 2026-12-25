/**
 * The company's calendars with the server's key, for free and busy times in the company. Needs
 * the `impersonate` permission like the mailstore: with it Stalwart treats the key as member of
 * every account (`AccessToken::is_member`, crates/common/src/auth/access_token.rs).
 */
import { chunk } from "../../src/lib/chunk";
import { DEFAULT_CALLS_PER_REQUEST } from "../account-rights";
import { foldInTurn } from "../in-turn";
import type { Result } from "./accounts";
import {
  type CalendarPatches,
  type CalendarShare,
  everyonePatches,
  newcomerPatches,
} from "./availability";
import {
  afterWrite,
  requestInPieces,
  resultOf,
  type SetResult,
  type StalwartRequest,
} from "./management";

const CALENDARS = ["urn:ietf:params:jmap:core", "urn:ietf:params:jmap:calendars"];

export const createCalendars = (request: StalwartRequest) => {
  /** The calendars of several accounts, with `shareWith`. */
  const list = async (accountIds: string[]): Promise<Record<string, CalendarShare[]>> => {
    const responses = await requestInPieces(
      request,
      accountIds.map((accountId) => [
        "Calendar/get",
        { accountId, properties: ["shareWith"] },
        accountId,
      ]),
      CALENDARS,
    );
    return Object.fromEntries(
      responses.map(([, args, accountId]) => [accountId, (args.list as CalendarShare[]) ?? []]),
    );
  };

  /** Ein Stück der Änderungen; `partly`, wenn Stalwart nur einen Teil davon annahm. */
  const write = async (piece: [string, CalendarPatches[string]][]): Promise<Result<null>> => {
    const responses = await request(
      piece.map(([accountId, update]) => ["Calendar/set", { accountId, update }, accountId]),
      CALENDARS,
    );
    const results = responses.map(([, args]) => resultOf(args as SetResult));
    const refused = results.find((result) => !result.ok);
    if (!refused) return { ok: true, value: null };
    return results.some((result) => result.ok || result.partly)
      ? { ...refused, partly: true }
      : refused;
  };

  /** Writes the patches; the number of calendars changed. */
  const apply = (patches: CalendarPatches): Promise<Result<number>> =>
    foldInTurn(
      chunk(Object.entries(patches), DEFAULT_CALLS_PER_REQUEST),
      { ok: true, value: 0 } as Result<number>,
      async (before, piece) => {
        if (!before.ok) return before;
        const step = write(piece);
        const result = await (before.value ? afterWrite(step) : step);
        const count = piece.reduce((sum, [, update]) => sum + Object.keys(update).length, 0);
        return result.ok ? { ok: true, value: before.value + count } : result;
      },
    );

  /** Stalwart's refusals (and a server that cannot be reached) as values, not exceptions. */
  const attempt = async (work: () => Promise<Result<number>>): Promise<Result<number>> => {
    try {
      const result = await work();
      return result.ok ? result : { ...result, error: `Kalender: ${result.error}` };
    } catch (error) {
      return { ok: false, error: `Kalender: ${(error as Error).message}` };
    }
  };

  return {
    /** A new person in the company (`people` includes them). */
    welcome: (newcomer: string, people: string[]) =>
      attempt(async () => apply(newcomerPatches(newcomer, await list(people)))),
    /** Every calendar of `people` shows every colleague; the number of calendars changed. */
    showEveryone: (people: string[]) =>
      attempt(async () => apply(everyonePatches(await list(people)))),
  };
};

export type Calendars = ReturnType<typeof createCalendars>;
