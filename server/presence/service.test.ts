// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createHub, type LiveEvent } from "../live/hub";
import { createMemoryPresenceStore } from "./memory-store";
import { createPresence } from "./service";

const setup = (onMobile: string[] = []) => {
  const hub = createHub();
  const heard: LiveEvent[] = [];
  hub.subscribe({ me: "max", accountIds: ["max"] }, (event) => heard.push(event));
  const store = createMemoryPresenceStore(onMobile);
  return { hub, store, heard, presence: createPresence({ store, hub }) };
};

describe("createPresence", () => {
  beforeEach(() => vi.useFakeTimers({ now: new Date("2026-10-23T15:00:00.000Z") }));
  afterEach(() => vi.useRealTimers());

  it("tells everyone who chose which status, and takes it back", async () => {
    const { presence, heard } = setup(["sandra"]);
    const away = { memberId: "jonas", mode: "away", until: null } as const;
    await presence.setStatus(away);
    expect(heard.at(-1)).toEqual({
      type: "people",
      statuses: [away],
      onMobile: ["sandra"],
      onCall: [],
    });
    expect(await presence.people()).toEqual({
      online: ["max"],
      onMobile: ["sandra"],
      onCall: [],
      statuses: [away],
    });
    await presence.setStatus({ memberId: "jonas", mode: "available", until: null });
    expect(heard.at(-1)).toMatchObject({ statuses: [], onMobile: ["sandra"] });
  });

  it("tells everyone when a status runs out, also after days", async () => {
    const { presence, heard } = setup();
    const changes = vi.fn();
    presence.connectPhone({ onCall: async () => ["max"], statusesChanged: changes });
    const until = "2026-10-26T07:00:00.000Z";
    await presence.setStatus({ memberId: "anna", mode: "dnd", until });
    await vi.advanceTimersByTimeAsync(Date.parse(until) - Date.now() - 1000);
    expect(heard.at(-1)).toMatchObject({ statuses: [{ memberId: "anna" }] });
    changes.mockClear();
    await vi.advanceTimersByTimeAsync(1000);
    expect(heard.at(-1)).toMatchObject({ type: "people", statuses: [], onCall: ["max"] });
    expect(changes).toHaveBeenCalledTimes(1);
  });

  it("waits after a restart for a status set before it", async () => {
    const { store, presence, heard } = setup();
    await store.setStatus({ memberId: "anna", mode: "away", until: "2026-10-23T16:00:00.000Z" });
    await presence.watch();
    await vi.advanceTimersByTimeAsync(3_600_000);
    expect(heard.at(-1)).toMatchObject({ type: "people", statuses: [] });
  });
});
