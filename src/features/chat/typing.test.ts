import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { startTyping, stopTyping, useTyping } from "./typing";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

it("zeigt, wer im Kanal schreibt, bis zu einer Nachricht oder sechs Sekunden", () => {
  const here = renderHook(() => useTyping("c1"));
  const other = renderHook(() => useTyping("c2"));
  act(() => {
    startTyping("c1", "anna");
    startTyping("c1", "max");
  });
  expect(here.result.current).toEqual(["anna", "max"]);
  expect(other.result.current).toEqual([]);
  act(() => stopTyping("c1", "max"));
  expect(here.result.current).toEqual(["anna"]);
  act(() => vi.advanceTimersByTime(3000));
  act(() => startTyping("c1", "anna"));
  act(() => vi.advanceTimersByTime(4000));
  expect(here.result.current).toEqual(["anna"]);
  act(() => vi.advanceTimersByTime(2100));
  expect(here.result.current).toEqual([]);
});
