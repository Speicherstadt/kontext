import { act, renderHook } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { showCodes, useShownCodes } from "./queries";

it("zeigt die Codes des gerade Gesendeten, bis sie weitergegeben sind, nur im Arbeitsspeicher", () => {
  const write = vi.spyOn(Storage.prototype, "setItem");
  const { result, rerender } = renderHook(useShownCodes);
  const empty = result.current;
  expect(empty).toEqual([]);
  rerender();
  expect(result.current).toBe(empty);
  const codes = [{ to: "anna@weber-haustechnik.test", code: "123456" }];
  act(() => showCodes(codes));
  expect(result.current).toBe(codes);
  act(() => showCodes([]));
  expect(result.current).toEqual([]);
  expect(write).not.toHaveBeenCalled();
  write.mockRestore();
});
