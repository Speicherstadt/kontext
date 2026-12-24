// @vitest-environment node
/** Wer angemeldet ist, wenn die Sendezeit vorbei ist, und was er davon sieht (#699). */
import { describe, expect, it } from "vitest";
import type { UserJmap } from "../external/user-jmap";
import { memoryScheduledStore } from "./memory-store";
import { createScheduledMover } from "./mover";

const NOW = new Date("2026-12-24T10:00:00Z");
/** Länger als die fünf Minuten zum Ablegen vorbei. */
const mail = { accountId: "info", emailId: "m1", sendAt: "2026-12-24T09:50:00.000Z" };
// biome-ignore lint/suspicious/noExplicitAny: Attrappe, die Argumente sind je Aufruf andere
type Args = Record<string, any>;
type Person = { seesFolder: boolean; memberOf: string[] };

/** Antworten wie Stalwart 1.3.1 (mailbox/query.rs, email/get.rs, assert_is_member in api/request.rs). */
const run = async (
  people: Record<string, Person>,
  status: string,
  keywords: Record<string, boolean> = {},
) => {
  const box = { folder: "scheduled" };
  const callAs = ({ seesFolder, memberOf }: Person) =>
    (async (calls: [string, Args, string][]) =>
      calls.map(([name, args]) => {
        if (name === "Mailbox/query") {
          const { role } = args.filter;
          return { ids: role === "scheduled" && !seesFolder ? [] : [role] };
        }
        if (name === "Email/get")
          return { list: seesFolder ? [{ mailboxIds: { [box.folder]: true }, keywords }] : [] };
        if (name === "EmailSubmission/query")
          return memberOf.includes(args.accountId)
            ? { ids: args.filter.undoStatus === status ? ["s1"] : [] }
            : undefined;
        box.folder = args.update.m1["mailboxIds/drafts"] ? "drafts" : "sent";
        return { updated: {} };
      })) as unknown as UserJmap["call"];
  const store = memoryScheduledStore();
  await store.put(mail, "u");
  const signedIn = { ...people };
  const mover = createScheduledMover({
    store,
    sessionsFor: async () => Object.keys(signedIn).map((sessionId) => ({ sessionId, userId: "u" })),
    jmapFor: async (id) => ({ call: callAs(signedIn[id]!) }),
    now: () => NOW,
  });
  await mover.tick();
  return { box, store, mover, signedIn };
};

describe("Takt für geplante Mails", () => {
  it("vergisst die Zeit nicht, wenn die Angemeldete den Ordner „Geplant“ nicht sieht", async () => {
    const { box, store, mover, signedIn } = await run(
      { anna: { seesFolder: false, memberOf: [] } },
      "final",
    );
    signedIn.jonas = { seesFolder: true, memberOf: ["info"] };
    await mover.tick();
    expect(box.folder).toBe("sent");
    expect(await store.list("info")).toEqual([]);
  });
  it("fragt nach ihr auch das Mitglied, das im selben Takt angemeldet ist", async () => {
    const { box } = await run(
      { anna: { seesFolder: false, memberOf: [] }, max: { seesFolder: true, memberOf: ["info"] } },
      "final",
    );
    expect(box.folder).toBe("sent");
  });
  it("legt die Kopie einer gestoppten Mail nicht unter Gesendet, weil nur die Vertretung angemeldet ist", async () => {
    const { box } = await run({ vertretung: { seesFolder: true, memberOf: [] } }, "canceled", {
      "$kontext-copy-rechnung-m7": true,
    });
    expect(box.folder).toBe("scheduled");
  });
  it("legt die Kopie nicht unter Gesendet, solange Stalwart das Original noch hält", async () => {
    const { box } = await run({ vertretung: { seesFolder: true, memberOf: [] } }, "pending", {
      "$kontext-copy-rechnung-m7": true,
    });
    expect(box.folder).toBe("scheduled");
  });
});
