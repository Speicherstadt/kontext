// @vitest-environment node
/** Der Abgleich nach einer Änderung läuft im Hintergrund noch einmal, wenn es nötig ist. */
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createMailboxFolders, type MailboxPeople } from "./mailboxes";
import type { Schreibzeug } from "./schreibzeug";

const GAPS = [10, 100, 1000];

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** Schreibzeug, das nur antwortet, solange `state.up` gilt, und Stalwart mit `state.emails`. */
const setup = () => {
  const state = { up: true, emails: ["anna@weber.test"], shared: [] as string[] };
  const syncs: number[] = [];
  const steps: string[] = [];
  const start = Date.now();
  const schreibzeug = {
    shares: async () => {
      syncs.push(Date.now() - start);
      if (!state.up) throw new Error("nicht erreichbar");
      return state.shared.map((email) => ({ userId: email, email, role: "edit" }));
    },
    share: async (_owner: unknown, _id: string, email: string) => {
      state.shared = [...state.shared, email];
    },
    unshare: async (_owner: unknown, _id: string, userId: string) => {
      state.shared = state.shared.filter((email) => email !== userId);
    },
  } as unknown as Schreibzeug;
  const load = async (): Promise<MailboxPeople[]> => {
    steps.push("lesen");
    const people = state.emails.map((email) => ({ email, role: "edit" as const }));
    return ["m1", "m2"].map((id) => ({ id, email: `${id}@weber.test`, people }));
  };
  const { changed } = createMailboxFolders({
    schreibzeug,
    load,
    forget: () => void steps.push("vergessen"),
    ids: { get: async (id) => id, set: async () => {} },
    repeatAfterMs: GAPS,
  });
  return { state, syncs, steps, changed };
};

it("läuft nach einem gelungenen Abgleich nicht noch einmal", async () => {
  const { syncs, steps, changed } = setup();
  await changed("m1");
  expect(vi.getTimerCount()).toBe(0);
  expect(syncs).toEqual([0]);
  expect(steps).toEqual(["vergessen", "lesen"]);
});

it("wiederholt einen gescheiterten, bis er gelingt, mit dem Stand von dann", async () => {
  const { state, syncs, steps, changed } = setup();
  state.up = false;
  await expect(changed("m1")).rejects.toThrow("nicht erreichbar");
  await vi.advanceTimersByTimeAsync(10);
  state.up = true;
  state.emails = ["max@weber.test"];
  await vi.advanceTimersByTimeAsync(10_000);
  expect(syncs).toEqual([0, 10, 110]);
  expect(state.shared).toEqual(["max@weber.test"]);
  expect(steps).toEqual(Array.from({ length: 3 }, () => ["vergessen", "lesen"]).flat());
});

it("hört nach dem letzten Abstand auf", async () => {
  const { state, syncs, changed } = setup();
  state.up = false;
  await expect(changed("m1")).rejects.toThrow("nicht erreichbar");
  await vi.advanceTimersByTimeAsync(1_000_000);
  expect(syncs).toEqual([0, 10, 110, 1110]);
  expect(vi.getTimerCount()).toBe(0);
});

it("beginnt mit jeder Änderung neu, je Postfach mit einer Reihe", async () => {
  const { state, syncs, changed } = setup();
  state.up = false;
  // Zwei zugleich teilen sich auch die Reihe.
  await Promise.allSettled([changed("m1"), changed("m1")]);
  expect(vi.getTimerCount()).toBe(1);
  await vi.advanceTimersByTimeAsync(50);
  await changed("m1").catch(() => undefined);
  expect(vi.getTimerCount()).toBe(1);
  await changed("m2").catch(() => undefined);
  expect(vi.getTimerCount()).toBe(2);
  syncs.length = 0;
  await vi.advanceTimersByTimeAsync(1_000_000);
  expect(syncs).toEqual([60, 60, 160, 160, 1160, 1160]);
});

it("endet, wenn der Abgleich nach einer neuen Änderung gelingt", async () => {
  const { state, syncs, changed } = setup();
  state.up = false;
  await changed("m1").catch(() => undefined);
  state.up = true;
  await changed("m1");
  expect(vi.getTimerCount()).toBe(0);
  expect(syncs).toEqual([0, 0]);
});

it("läuft ohne Antwort auf die Änderung alle Abstände ab, auch wenn er gelingt", async () => {
  const { state, syncs, changed } = setup();
  await changed("m1", false);
  // Stalwart führt die Änderung erst später aus.
  await vi.advanceTimersByTimeAsync(500);
  state.emails = [];
  await vi.advanceTimersByTimeAsync(1_000_000);
  expect(syncs).toEqual([0, 10, 110, 1110]);
  expect(state.shared).toEqual([]);
  expect(vi.getTimerCount()).toBe(0);
});

it("vergisst eine Änderung ohne Antwort auch nach der nächsten nicht", async () => {
  const { syncs, changed } = setup();
  await changed("m1", false);
  await changed("m1");
  await vi.advanceTimersByTimeAsync(1_000_000);
  expect(syncs).toEqual([0, 0, 10, 110, 1110]);
  await changed("m1");
  expect(vi.getTimerCount()).toBe(0);
});
