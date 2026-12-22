import { act, renderHook } from "@testing-library/react";
import type { PrivateKey } from "openpgp";
import { afterEach, expect, it, vi } from "vitest";
import { currentUnlocked, keepUnlocked, lock, subscribeUnlocked, useUnlockedKey } from "./queries";

const key = { getFingerprint: () => "AB" } as unknown as PrivateKey;

afterEach(lock);

it("hält den entsperrten Schlüssel bis zum Sperren, für jeden Leser", () => {
  const one = renderHook(useUnlockedKey);
  const two = renderHook(useUnlockedKey);
  expect(currentUnlocked()).toBeNull();
  act(() => keepUnlocked(key));
  expect([one.result.current, two.result.current, currentUnlocked()]).toEqual([key, key, key]);
  act(lock);
  expect([one.result.current, two.result.current, currentUnlocked()]).toEqual([null, null, null]);
});

it("meldet jedes Entsperren und Sperren sofort, auch ohne Änderung, bis zum Abmelden", () => {
  const seen = vi.fn();
  const unsubscribe = subscribeUnlocked(() => seen(currentUnlocked()));
  lock();
  keepUnlocked(key);
  keepUnlocked(key);
  lock();
  expect(seen.mock.calls).toEqual([[null], [key], [key], [null]]);
  expect(unsubscribe()).toBeUndefined();
  lock();
  expect(seen).toHaveBeenCalledTimes(4);
});

it("schreibt den Schlüssel nicht in den Speicher des Browsers", () => {
  const write = vi.spyOn(Storage.prototype, "setItem");
  keepUnlocked(key);
  lock();
  expect(write).not.toHaveBeenCalled();
  write.mockRestore();
});
