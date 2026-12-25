// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Env } from "../env";
import { backNotice, createSnoozeWaker, noReplyNotice } from "./waker";

const env = { STALWART_URL: "http://stalwart" } as Env;
const due = {
  accountId: "info",
  emailId: "m1",
  until: "",
  by: "jonas",
  userId: "u-jonas",
  createdAt: new Date("2026-10-24T10:00:00Z"),
};

/**
 * Stalwart: sessions by token, each seeing some accounts; the mail always in the snoozed folder and
 * in Sent, alone in its conversation.
 */
const stalwart = (accountsOf: Record<string, Record<string, { isReadOnly: boolean }>>) => {
  const used: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const token = String(
        (init?.headers as Record<string, string> | undefined)?.authorization,
      ).slice(7);
      if (url.endsWith("/jmap/session")) {
        return Response.json({ apiUrl: "https://public/jmap/", accounts: accountsOf[token] });
      }
      used.push(token);
      const { methodCalls } = JSON.parse(String(init?.body)) as {
        methodCalls: [string, Record<string, unknown>, string][];
      };
      return Response.json({
        methodResponses: methodCalls.map(([name, args, id]) => {
          if (name === "Mailbox/query") {
            return [name, { ids: [(args.filter as { role: string }).role] }, id];
          }
          if (name === "Thread/get") return [name, { list: [{ emailIds: ["m1"] }] }, id];
          if (name === "Email/get") return [name, { list: [mail] }, id];
          return [name, { updated: { m1: null } }, id];
        }),
      });
    }),
  );
  return used;
};

const mail = {
  id: "m1",
  mailboxIds: { snoozed: true, sent: true },
  keywords: {},
  subject: "Angebot",
  from: [],
  to: [{ name: "Markus", email: "m@x.de" }],
  messageId: ["angebot@x.de"],
};

afterEach(() => vi.unstubAllGlobals());

describe("createSnoozeWaker", () => {
  it("acts as a colleague when the one who put it away cannot, and tells them without what", async () => {
    // Jonas's session has no token any more; Max may write in info@.
    const used = stalwart({ max: { info: { isReadOnly: false } } });
    const removed: string[] = [];
    const notify = vi.fn(async () => undefined);
    const waker = createSnoozeWaker({
      env,
      grants: { accessToken: async (sessionId) => (sessionId === "s-max" ? "max" : null) },
      store: {
        due: async () => [due],
        remove: async (_accountId, ids) => void removed.push(...ids),
        sessionsFor: async () => [
          { sessionId: "s-jonas", userId: "u-jonas" },
          { sessionId: "s-max", userId: "u-max" },
        ],
      },
      notify,
    });
    await waker.tick();
    expect(used.length).toBeGreaterThan(0);
    expect(new Set(used)).toEqual(new Set(["max"]));
    expect(removed).toEqual(["m1"]);
    expect(notify).toHaveBeenCalledWith(["jonas"], backNotice(due, null));
    expect(backNotice(due, null).body).not.toContain("Angebot");
  });

  it("tells the one who put it away what is back when it is done with their own session", async () => {
    stalwart({ jonas: { info: { isReadOnly: false } } });
    const notify = vi.fn(async () => undefined);
    const waker = createSnoozeWaker({
      env,
      grants: { accessToken: async () => "jonas" },
      store: {
        due: async () => [due],
        remove: async () => undefined,
        sessionsFor: async () => [{ sessionId: "s-jonas", userId: "u-jonas" }],
      },
      notify,
    });
    await waker.tick();
    expect(notify).toHaveBeenCalledWith(
      ["jonas"],
      backNotice(due, { subject: "Angebot", from: [] }),
    );
  });

  it("keeps it due when nobody may write in the mailbox", async () => {
    stalwart({ max: { info: { isReadOnly: true } } });
    const removed: string[] = [];
    const waker = createSnoozeWaker({
      env,
      grants: { accessToken: async () => "max" },
      store: {
        due: async () => [due],
        remove: async (_accountId, ids) => void removed.push(...ids),
        sessionsFor: async () => [{ sessionId: "s-max", userId: "u-max" }],
      },
      notify: async () => undefined,
    });
    await waker.tick();
    expect(removed).toEqual([]);
  });

  it("reminds of a sent mail nobody answered", async () => {
    stalwart({ jonas: { info: { isReadOnly: false } } });
    const notify = vi.fn(async () => undefined);
    const reminder = { ...due, noReply: true };
    const waker = createSnoozeWaker({
      env,
      grants: { accessToken: async () => "jonas" },
      store: {
        due: async () => [reminder],
        remove: async () => undefined,
        sessionsFor: async () => [{ sessionId: "s-jonas", userId: "u-jonas" }],
      },
      notify,
    });
    await waker.tick();
    expect(notify).toHaveBeenCalledWith(
      ["jonas"],
      noReplyNotice(reminder, { subject: "Angebot", to: mail.to }),
    );
    expect(noReplyNotice(reminder, { subject: "Angebot", to: mail.to }).title).toBe(
      "Keine Antwort: Markus",
    );
  });
});
