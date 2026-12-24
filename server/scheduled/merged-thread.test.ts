// @vitest-environment node
import { describe, expect, it } from "vitest";
import { copyMark, copyOrigin } from "../../src/lib/copy-mark";
import type { UserJmap } from "../external/user-jmap";
import { release } from "./scheduled";

const NOW = new Date("2026-12-24T10:10:00Z");
const sendAt = "2026-12-24T10:00:00.000Z";
const mail = { accountId: "jonas", emailId: "caaaaaar", sendAt };

type Args = { filter?: Record<string, unknown>; ids?: string[]; update?: object };

/**
 * Stalwart, nachdem es die Unterhaltung der geplanten Mail mit einer anderen zusammengelegt hat: Die
 * Mails in `waiting` liegen in „Geplant“, die gemerkte Kennung kennt es nicht mehr.
 */
const stalwart = (
  waiting: Record<string, Record<string, boolean>>,
  status: "final" | "canceled" | "pending" | null,
) => {
  const sets: unknown[] = [];
  const answer = (name: string, { filter, ids, update }: Args) => {
    if (name === "Mailbox/query") return { ids: [filter?.role] };
    if (name === "EmailSubmission/query") {
      // Eine Kopie hat keinen eigenen Versand, nur ihre Vorlage.
      const isCopy = Object.values(waiting).some((keywords) => copyOrigin(keywords));
      const asksCopy = isCopy && String(filter?.emailIds) === mail.emailId;
      return { ids: filter?.undoStatus === status && !asksCopy ? ["s1"] : [] };
    }
    if (name === "Email/query") return { ids: Object.keys(waiting) };
    if (name === "Email/get")
      return {
        list: ids?.flatMap((id) =>
          waiting[id] ? [{ id, mailboxIds: { scheduled: true }, keywords: waiting[id] }] : [],
        ),
      };
    sets.push(update);
    return { updated: {} };
  };
  const call = (async (calls: [string, Args, string][]) =>
    calls.map(([name, args]) => answer(name, args))) as unknown as UserJmap["call"];
  return { call, sets };
};

describe("Geplante Mail nach dem Zusammenlegen ihrer Unterhaltung", () => {
  it("kommt verschickt nach Gesendet, unter ihrer neuen Kennung", async () => {
    const { call, sets } = stalwart({ buaaaaas: {}, buaaaaar: {} }, "final");
    expect(await release(call, mail, NOW)).toBe("done");
    expect(sets).toEqual([{ buaaaaar: { "mailboxIds/scheduled": null, "mailboxIds/sent": true } }]);
  });

  it("kommt gestoppt zu den Entwürfen", async () => {
    const { call, sets } = stalwart({ buaaaaar: {} }, "canceled");
    expect(await release(call, mail, NOW)).toBe("done");
    const toDrafts = { "mailboxIds/scheduled": null, "mailboxIds/drafts": true };
    expect(sets).toEqual([{ buaaaaar: { ...toDrafts, "keywords/$draft": true } }]);
  });

  it("kommt als eigene Kopie einer nie gesendeten Mail in den Papierkorb", async () => {
    const { call, sets } = stalwart(
      { buaaaaar: { [copyMark("info", "daaaaaat")]: true } },
      "canceled",
    );
    expect(await release(call, mail, NOW)).toBe("done");
    expect(sets).toEqual([
      { buaaaaar: { "mailboxIds/scheduled": null, "mailboxIds/trash": true } },
    ]);
  });

  it("bleibt liegen, solange Stalwart sie noch hält", async () => {
    const { call, sets } = stalwart({ buaaaaar: {} }, "pending");
    expect(await release(call, mail, NOW)).toBe("held");
    expect(sets).toEqual([]);
  });

  it("lässt eine andere Mail in Geplant liegen, wenn die gemerkte weg ist", async () => {
    const { call, sets } = stalwart({ caaaaaas: {}, buaaaaas: {}, baaaaar: {} }, "final");
    expect(await release(call, mail, NOW)).toBe("done");
    expect(sets).toEqual([]);
  });
});
