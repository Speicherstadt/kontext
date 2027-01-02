// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { People } from "../../server/model/presence";
import { createDemoServer } from "./server";
import { createStore } from "./store";

const ORIGIN = "https://demo.test";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

it("behält in der Demo den eigenen Status", async () => {
  const serve = createDemoServer({ ...createStore(), user: "jonas" }, ORIGIN);
  const status = { mode: "dnd", until: "2027-01-02T12:00:00.000Z" };
  const set = new Request(`${ORIGIN}/api/presence/status`, {
    method: "PUT",
    body: JSON.stringify(status),
  });
  expect((await serve(set))?.status).toBe(204);
  const people = (await (await serve(new Request(`${ORIGIN}/api/presence`)))!.json()) as People;
  expect(people.statuses).toContainEqual({ ...status, memberId: "jonas" });
});
