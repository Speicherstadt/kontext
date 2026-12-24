import { isJmapError } from "./client";

/**
 * What an account shares of one kind: nothing when it shares only others, as after a calendar was
 * taken back and the mailbox was not. Stalwart then refuses the method for the whole account
 * (`account_error` in crates/jmap/src/api/auth.rs), and a failed query would keep showing what it
 * had loaded.
 */
export const ofSharedKind = <T>(list: Promise<T[]>): Promise<T[]> =>
  list.catch((error: unknown) => {
    if (isJmapError(error) && error.type === "accountNotSupportedByMethod") return [];
    throw error;
  });
