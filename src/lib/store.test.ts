import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { createStore } from "./store";

describe("createStore", () => {
  it("gibt außerhalb und in React denselben Wert, bis er ersetzt wird", () => {
    const first = { name: "Anna" };
    const store = createStore(first);
    const { result, rerender } = renderHook(store.use);
    rerender();
    expect(result.current).toBe(first);
    const second = { name: "Max" };
    act(() => store.set(second));
    expect(result.current).toBe(second);
    expect(store.get()).toBe(second);
  });

  it("meldet jedes Setzen sofort mit dem neuen Wert, auch beim selben, bis zum Abmelden", () => {
    const store = createStore(0);
    const seen = vi.fn();
    const unsubscribe = store.subscribe(() => seen(store.get()));
    store.set(1);
    store.set(1);
    unsubscribe();
    store.set(2);
    expect(seen.mock.calls).toEqual([[1], [1]]);
  });

  it("meldet einem Leser nichts mehr, den ein anderer beim Benachrichtigen abmeldet", () => {
    const store = createStore(0);
    const removed = vi.fn();
    let leave = () => {};
    store.subscribe(() => leave());
    leave = store.subscribe(removed);
    store.set(1);
    expect(removed).not.toHaveBeenCalled();
  });

  it("hält zwei Stores getrennt", () => {
    const one = createStore(0);
    const two = createStore(0);
    const seen = vi.fn();
    two.subscribe(seen);
    one.set(1);
    expect(two.get()).toBe(0);
    expect(seen).not.toHaveBeenCalled();
  });
});
