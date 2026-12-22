import { afterEach, describe, expect, it, vi } from "vitest";
import { withinLimit } from "@/lib/within-limit";

afterEach(() => vi.useRealTimers());

describe("withinLimit", () => {
  it("geht weiter, sobald der Schritt fertig ist, auch mit einem Fehler", async () => {
    vi.useFakeTimers();
    await withinLimit(async () => "fertig", 1000);
    await withinLimit(async () => {
      throw new Error("weg");
    }, 1000);
    await withinLimit(() => {
      throw new Error("gleich weg");
    }, 1000);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("wartet nicht länger als erlaubt", async () => {
    vi.useFakeTimers();
    const done = vi.fn();
    void withinLimit(() => new Promise(() => {}), 1000).then(done);
    await vi.advanceTimersByTimeAsync(999);
    expect(done).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(done).toHaveBeenCalledOnce();
  });
});
