import { describe, expect, it } from "vitest";
import type { Invocation, JmapClient } from "./client";
import { stopSending } from "./scheduled";

/** Stalwart, nachdem die Unterhaltung der Mail mit einer anderen zusammengelegt wurde. */
const mergedThread = () =>
  ({
    call: async (name: string) =>
      ({
        "Email/get": { list: [{ keywords: {} }] },
        "EmailSubmission/query": { ids: ["s1"] },
        "EmailSubmission/get": {
          list: [{ id: "s1", emailId: "caaaaaar", undoStatus: "pending" }],
        },
      })[name],
    request: async (): Promise<Invocation[]> => [
      ["EmailSubmission/set", { updated: { s1: null } }, "c"],
      ["Email/set", { notUpdated: { caaaaaar: { type: "notFound" } } }, "c"],
    ],
  }) as unknown as JmapClient;

describe("stopSending nach dem Zusammenlegen zweier Unterhaltungen", () => {
  // Die Kennung einer Mail enthält in Stalwart die der Unterhaltung; der Versand behält die alte,
  // und Email/set findet die Mail darunter nicht (crates/jmap/src/email/set.rs, `prefix_id`).
  it("nennt die gestoppte Mail, damit sie unter ihrer neuen Kennung verschoben wird", async () => {
    const patch = { "mailboxIds/trash": true };
    expect(await stopSending(mergedThread(), "jonas", ["buaaaaar"], patch)).toEqual({
      stopped: ["buaaaaar"],
      late: [],
      unchanged: ["buaaaaar"],
    });
  });
});
