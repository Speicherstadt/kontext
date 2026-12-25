/**
 * Wiedervorlage in the demo: the Kontext server's own routes (server/snooze/routes.ts) on a store
 * in memory, run in the page – and what the server's waker does (server/snooze/waker.ts), here on
 * the demo's one-second beat: a mail that is due goes back to the inbox (`wake`, `remind`).
 */
import { Hono } from "hono";
import { snoozedSeed } from "../../dev/seed-snoozed";
import type { SessionInfo } from "../../server/session-info";
import { remind } from "../../server/snooze/follow-up";
import { memorySnoozeStore } from "../../server/snooze/memory-store";
import { createSnoozeRoutes } from "../../server/snooze/routes";
import { type Call, type Snooze, wake } from "../../server/snooze/snooze";
import type { DueSnooze } from "../../server/snooze/store";
import { handleRequest } from "./jmap";
import { type Store, visibleAccounts } from "./store";
import { sessionAccounts } from "./team";

const HOUR_MS = 3_600_000;

/** Who is asking, as the server's routes read it (server/session-info.ts); null when signed out. */
export const infoOf = (store: Store): SessionInfo | null => {
  const accounts = sessionAccounts(store);
  const me = visibleAccounts(store)[0];
  return accounts && me ? { sessionId: me.id, accounts, name: me.fullName } : null;
};

/** JMAP calls as the signed-in person; a method error answers undefined (server/snooze/snooze.ts). */
export const callOf =
  (store: Store): Call =>
  async <T>(methodCalls: unknown[]) =>
    (await handleRequest(store, { methodCalls: methodCalls as never })).methodResponses.map(
      ([name, result]) => (name === "error" ? undefined : (result as T)),
    );

/** The mails put away at the start of the demo, found by their subject (dev/seed-snoozed.ts). */
const seeded = (store: Store, now: Date): Snooze[] =>
  snoozedSeed.flatMap(({ owner, subject, inHours }) => {
    const email = [...store.emails.values()].find(
      (candidate) => candidate.accountId === owner && candidate.subject === subject,
    );
    return email
      ? [
          {
            accountId: owner,
            emailId: email.id,
            until: new Date(now.getTime() + inHours * HOUR_MS).toISOString(),
            // `by` is the personal account of who put it away: Jonas, in info@ as well.
            by: "jonas",
          },
        ]
      : [];
  });

/** Wiedervorlagen of the demo: /api/snoozes, and the way back when they are due. */
export const createSnoozes = (store: Store, now: () => Date = () => new Date()) => {
  const { rows, store: snoozes } = memorySnoozeStore();
  rows.push(
    ...seeded(store, now()).map((snooze) => ({ ...snooze, userId: "demo", createdAt: now() })),
  );

  const bringBack = (snooze: DueSnooze) =>
    snooze.noReply ? remind(callOf(store), snooze) : wake(callOf(store), snooze);

  /** Brings one mail back, then forgets its time; a failure leaves it due for the next beat. */
  const bringBackOne = async (snooze: DueSnooze) => {
    try {
      await bringBack(snooze);
      await snoozes.remove(snooze.accountId, [snooze.emailId]);
    } catch (error) {
      console.warn(`[demo] Wiedervorlage ${snooze.emailId}: ${(error as Error).message}`);
    }
  };

  return {
    routes: new Hono().route(
      "/api/snoozes",
      createSnoozeRoutes({ store: snoozes, infoOf: async () => infoOf(store), now }),
    ),
    /**
     * Everything due in the mailboxes of whoever is signed in; what is not theirs stays due until
     * someone comes who sees it (the server's waker likewise waits for a sign-in that may write).
     * The rounds follow one another: one is awaited before the next is planned (server.ts).
     */
    bringBackDue: async () => {
      const mine = new Set(visibleAccounts(store).map((account) => account.id));
      const due = (await snoozes.due(now())).filter((snooze) => mine.has(snooze.accountId));
      for (const snooze of due) await bringBackOne(snooze);
    },
  };
};

/** Whether a path is the Wiedervorlage's. */
export const isSnoozePath = (path: string) => path.startsWith("/api/snoozes");
