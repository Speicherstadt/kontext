// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import type { UserJmap } from "../external/user-jmap";
import { memoryScheduledStore } from "./memory-store";
import { createScheduledMover } from "./mover";

const NOW = new Date("2026-12-24T10:00:00Z");
const mail = { accountId: "info", emailId: "m1", sendAt: "2026-12-24T09:59:00.000Z" };

type World = { folder: string | null; pending: boolean; refuses?: boolean };

/** Stalwart mit einer Mail in `folder`; wer kein Mitglied ist, erfährt nichts über den Versand. */
const stalwart = (world: World, member: boolean) => {
  const sets: unknown[] = [];
  const call = (async (calls: [string, Record<string, unknown>, string][]) =>
    calls.map(([name, args]) => {
      if (name === "Mailbox/query") return { ids: [(args.filter as { role: string }).role] };
      if (name === "EmailSubmission/query")
        return member ? { ids: world.pending ? ["s1"] : [] } : undefined;
      if (name === "Email/get")
        return { list: world.folder ? [{ mailboxIds: { [world.folder]: true } }] : [] };
      sets.push(args.update);
      return world.refuses ? { notUpdated: { m1: { description: "nein" } } } : { updated: {} };
    })) as unknown as UserJmap["call"];
  return { call, sets };
};

const run = async (world: World, members: Record<string, boolean | null> = { jonas: true }) => {
  const store = memoryScheduledStore();
  await store.put(mail, "u-jonas");
  const seen = Object.fromEntries(
    Object.entries(members).map(([id, member]) => [id, stalwart(world, member === true)]),
  );
  const mover = createScheduledMover({
    store,
    sessionsFor: async () => Object.keys(members).map((sessionId) => ({ sessionId, userId: "u" })),
    // null: abgelaufene Anmeldung
    jmapFor: async (id) => (members[id] === null ? null : { call: seen[id]!.call }),
    now: () => NOW,
  });
  await mover.tick();
  const setsOf = (id: string) => seen[id]!.sets;
  return { setsOf, left: (await store.list("info")).length, store, mover };
};

const toSent = [{ m1: { "mailboxIds/scheduled": null, "mailboxIds/sent": true } }];

afterEach(() => vi.restoreAllMocks());

describe("createScheduledMover", () => {
  it("bringt eine verschickte Mail nach Gesendet und vergisst ihre Zeit", async () => {
    const { setsOf, left } = await run({ folder: "scheduled", pending: false });
    expect(setsOf("jonas")).toEqual(toSent);
    expect(left).toBe(0);
  });

  it("lässt sie liegen, solange Stalwart sie noch hält oder den Versand wiederholt", async () => {
    const { setsOf, left } = await run({ folder: "scheduled", pending: true });
    expect(setsOf("jonas")).toEqual([]);
    expect(left).toBe(1);
  });

  it("fasst eine zurückgeholte oder gelöschte Mail nicht an", async () => {
    for (const folder of ["drafts", "trash", null]) {
      const { setsOf, left } = await run({ folder, pending: false });
      expect(setsOf("jonas")).toEqual([]);
      expect(left).toBe(0);
    }
  });

  it("nimmt die Anmeldung eines Mitglieds, wenn die erste den Versand nicht sieht", async () => {
    const world = { folder: "scheduled", pending: false };
    const { setsOf, left } = await run(world, { weg: null, vertretung: false, max: true });
    expect(setsOf("vertretung")).toEqual([]);
    expect(setsOf("max")).toEqual(toSent);
    expect(left).toBe(0);
  });

  it("wartet, wenn kein Mitglied angemeldet ist", async () => {
    const { left } = await run({ folder: "scheduled", pending: false }, { vertretung: false });
    expect(left).toBe(1);
  });

  it("versucht es nach einer Ablehnung beim nächsten Mal wieder", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const world: World = { folder: "scheduled", pending: false, refuses: true };
    const { left, mover, store } = await run(world);
    expect(left).toBe(1);
    world.refuses = false;
    await mover.tick();
    expect(await store.list("info")).toEqual([]);
  });

  it("rührt nichts an, dessen Zeit noch kommt", async () => {
    const store = memoryScheduledStore();
    await store.put({ ...mail, sendAt: "2026-12-24T10:01:00.000Z" }, "u");
    const jmapFor = vi.fn(async () => null);
    const sessionsFor = async () => [{ sessionId: "jonas", userId: "u" }];
    await createScheduledMover({ store, sessionsFor, jmapFor, now: () => NOW }).tick();
    expect(jmapFor).not.toHaveBeenCalled();
  });
});
