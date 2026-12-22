// @vitest-environment node
import { expect, it, vi } from "vitest";
import { sleep } from "./sleep";

it("hält den Prozess nicht am Leben", async () => {
  const timers = vi.spyOn(globalThis, "setTimeout");
  await sleep(1, new AbortController().signal);
  const timer = timers.mock.results[0]?.value as NodeJS.Timeout;
  timers.mockRestore();
  expect(timer.hasRef()).toBe(false);
});

it("endet sofort nach einem Abbruch, auch einem früheren", async () => {
  const stop = new AbortController();
  const sleeping = sleep(60_000, stop.signal);
  stop.abort();
  await sleeping;
  await sleep(60_000, stop.signal);
});
