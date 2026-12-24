import { describe, expect, it } from "vitest";
import type { Invocation, JmapClient } from "./client";
import { stopSending } from "./scheduled";

type Submission = { id: string; emailId: string; undoStatus: string };
type Args = { filter?: { emailIds: string[] }; ids?: string[] };

/**
 * Stalwart, nachdem die Unterhaltung der Mails mit einer anderen zusammengelegt wurde: `sendings`
 * sind die Versände je neuer Kennung. Die Suche findet sie darunter, die Antwort nennt die alte.
 */
const mergedThread = (sendings: Record<string, Submission>) =>
  ({
    call: async (name: string, { filter, ids }: Args) =>
      ({
        "Email/get": { list: [{ keywords: {} }] },
        "EmailSubmission/query": {
          ids: filter?.emailIds.flatMap((id) => sendings[id]?.id ?? []),
        },
        "EmailSubmission/get": {
          list: Object.values(sendings).filter(({ id }) => ids?.includes(id)),
        },
      })[name],
    request: async (): Promise<Invocation[]> => [
      ["EmailSubmission/set", { updated: { s1: null } }, "c"],
      ["Email/set", { notUpdated: { caaaaaar: { type: "notFound" } } }, "c"],
    ],
  }) as unknown as JmapClient;

const waiting = { id: "s1", emailId: "caaaaaar", undoStatus: "pending" };
const sent = { id: "s2", emailId: "caaaaaas", undoStatus: "final" };

describe("stopSending nach dem Zusammenlegen zweier Unterhaltungen", () => {
  // Die Kennung einer Mail enthält in Stalwart die der Unterhaltung; der Versand behält die alte,
  // und Email/set findet die Mail darunter nicht (crates/jmap/src/email/set.rs, `prefix_id`).
  it("nennt die gestoppte Mail, damit sie unter ihrer neuen Kennung verschoben wird", async () => {
    const patch = { "mailboxIds/trash": true };
    const client = mergedThread({ buaaaaar: waiting });
    expect(await stopSending(client, "jonas", ["buaaaaar"], patch)).toEqual({
      stopped: ["buaaaaar"],
      late: [],
      unchanged: ["buaaaaar"],
    });
  });

  // Die Suche vergleicht nur den Teil der Kennung, der bleibt (crates/jmap/src/submission/query.rs,
  // `document_id`), `emailId` baut Stalwart aus der alten Unterhaltung (submission/get.rs).
  it("hält eine schon gesendete nicht für gestoppt", async () => {
    const client = mergedThread({ buaaaaas: sent });
    expect(await stopSending(client, "jonas", ["buaaaaas"])).toEqual({
      stopped: [],
      late: ["buaaaaas"],
      unchanged: [],
    });
  });

  it("unterscheidet auch mehrere: eine gestoppt, eine schon gesendet", async () => {
    const client = mergedThread({ buaaaaar: waiting, buaaaaas: sent });
    expect(await stopSending(client, "jonas", ["buaaaaar", "buaaaaas"])).toEqual({
      stopped: ["buaaaaar"],
      late: ["buaaaaas"],
      unchanged: ["buaaaaar"],
    });
  });
});
