import { describe, expect, it, vi } from "vitest";
import { batched } from "./batched";

/** Runs the queued flush when the test says so, instead of after a timer. */
const manual = () => {
  const queued: (() => void)[] = [];
  return { later: (run: () => void) => queued.push(run), run: () => queued.shift()?.() };
};

describe("batched", () => {
  it("loads what is asked in the same moment with one call, each getting its own answer", async () => {
    const load = vi.fn(async (keys: number[]) => keys.map((key) => key * 10));
    const timer = manual();
    const ask = batched(load, timer.later);
    const answers = Promise.all([ask(1), ask(2), ask(3)]);
    timer.run();
    expect(await answers).toEqual([10, 20, 30]);
    expect(load).toHaveBeenCalledTimes(1);
    expect(load).toHaveBeenCalledWith([1, 2, 3]);
  });

  it("starts a new call for what is asked after the flush", async () => {
    const load = vi.fn(async (keys: string[]) => keys);
    const timer = manual();
    const ask = batched(load, timer.later);
    const first = ask("a");
    timer.run();
    const second = ask("b");
    timer.run();
    expect([await first, await second]).toEqual(["a", "b"]);
    expect(load.mock.calls).toEqual([[["a"]], [["b"]]]);
  });

  it("fails every question of a call that fails", async () => {
    const timer = manual();
    const ask = batched(async () => Promise.reject(new Error("down")), timer.later);
    const answers = [ask(1), ask(2)];
    timer.run();
    for (const answer of answers) await expect(answer).rejects.toThrow("down");
  });
});
